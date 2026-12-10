import { ExportNodeError, type SsrfPolicy } from './node-types.js';

function parseIpv4(ip: string): number[] | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  const nums: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (!Number.isInteger(n) || n < 0 || n > 255) return null;
    nums.push(n);
  }
  return nums;
}

function isPrivateIpv4Bytes(bytes: number[]): boolean {
  const a = bytes[0]!;
  const b = bytes[1]!;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 192 && b === 0 && bytes[2] === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 0 && bytes[2] === 2) return true; // TEST-NET-1
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
  if (a === 198 && b === 51 && bytes[2] === 100) return true; // TEST-NET-2
  if (a === 203 && b === 0 && bytes[2] === 113) return true; // TEST-NET-3
  if (a >= 224) return true; // multicast & reserved
  return false;
}

function stripIpv6Zone(raw: string): string {
  const clean = raw.replace(/^\[|\]$/g, '');
  const zoneIdx = clean.indexOf('%');
  return zoneIdx >= 0 ? clean.slice(0, zoneIdx) : clean;
}

export function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = stripIpv6Zone(rawIp.trim()).toLowerCase();
  if (!ip) return true;

  const v4 = parseIpv4(ip);
  if (v4) return isPrivateIpv4Bytes(v4);

  if (!ip.includes(':')) return true;

  // Handle IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1 or ::ffff:7f00:1
  const lastColon = ip.lastIndexOf(':');
  const tail = ip.slice(lastColon + 1);
  if (tail.includes('.')) {
    const mappedV4 = parseIpv4(tail);
    if (mappedV4) return isPrivateIpv4Bytes(mappedV4);
  }
  if (ip.startsWith('::ffff:')) {
    const hexGroups = ip.slice(7).split(':');
    if (hexGroups.length === 2 && hexGroups.every((g) => /^[0-9a-f]{1,4}$/.test(g))) {
      const hi = parseInt(hexGroups[0]!, 16);
      const lo = parseInt(hexGroups[1]!, 16);
      return isPrivateIpv4Bytes([(hi >> 8) & 0xff, hi & 0xff, (lo >> 8) & 0xff, lo & 0xff]);
    }
  }

  if (ip === '::' || ip === '::1' || ip === '0:0:0:0:0:0:0:1' || ip === '0:0:0:0:0:0:0:0') {
    return true;
  }

  const firstGroup = ip.split(':')[0] || '0';
  if (/^[0-9a-f]{1,4}$/.test(firstGroup)) {
    const val = parseInt(firstGroup, 16);
    if ((val & 0xfe00) === 0xfc00) return true; // fc00::/7 ULA
    if ((val & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
    if ((val & 0xff00) === 0xff00) return true; // ff00::/8 multicast
  }
  if (ip.startsWith('2001:db8:')) return true; // documentation range

  return false;
}

export function matchesHostPattern(hostname: string, pattern: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  const pat = pattern.trim().toLowerCase().replace(/\.$/, '');
  if (!pat) return false;
  if (pat.startsWith('*.')) {
    const suffix = pat.slice(1); // ".example.com"
    return host.endsWith(suffix) && host.length > suffix.length;
  }
  return host === pat;
}

async function defaultResolveHostIps(hostname: string): Promise<string[]> {
  const dnsModuleName = 'node:dns/promises';
  const dns = (await import(/* @vite-ignore */ dnsModuleName)) as {
    lookup: (host: string, opts: { all: true }) => Promise<Array<{ address: string }>>;
  };
  const records = await dns.lookup(hostname, { all: true });
  return records.map((r) => r.address);
}

export async function validateSafeUrl(rawUrl: string, policy: SsrfPolicy = {}): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new ExportNodeError('INVALID_URL', `Invalid URL: ${rawUrl}`);
  }

  if (parsed.username || parsed.password) {
    throw new ExportNodeError('SSRF_BLOCKED', 'URLs containing embedded user:password credentials are not allowed.');
  }

  const allowedProtocols = policy.allowHttp ? ['https:', 'http:'] : ['https:'];
  if (!allowedProtocols.includes(parsed.protocol)) {
    throw new ExportNodeError(
      'SSRF_BLOCKED',
      `Protocol "${parsed.protocol}" is blocked (allowed: ${allowedProtocols.join(', ')}).`
    );
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!hostname) {
    throw new ExportNodeError('INVALID_URL', 'URL must include a hostname.');
  }

  if (!policy.allowPrivateNetworks && (hostname === 'localhost' || hostname.endsWith('.localhost') || hostname.endsWith('.local'))) {
    throw new ExportNodeError('SSRF_BLOCKED', `Local hostname "${hostname}" is blocked by SSRF policy.`);
  }

  if (policy.blockedHosts?.some((pat) => matchesHostPattern(hostname, pat))) {
    throw new ExportNodeError('SSRF_BLOCKED', `Hostname "${hostname}" is explicitly blocked.`);
  }

  if (policy.allowedHosts && policy.allowedHosts.length > 0) {
    const allowed = policy.allowedHosts.some((pat) => matchesHostPattern(hostname, pat));
    if (!allowed) {
      throw new ExportNodeError('SSRF_BLOCKED', `Hostname "${hostname}" is not in allowedHosts.`);
    }
  }

  if (!policy.allowPrivateNetworks) {
    if (parseIpv4(hostname) || hostname.includes(':')) {
      if (isPrivateOrReservedIp(hostname)) {
        throw new ExportNodeError('SSRF_BLOCKED', `Direct private or reserved IP "${hostname}" is blocked.`);
      }
      return parsed;
    }

    const resolver = policy.resolveHostIps ?? defaultResolveHostIps;
    let addresses: string[];
    try {
      addresses = await resolver(hostname);
    } catch (err) {
      throw new ExportNodeError('SSRF_BLOCKED', `Failed to resolve hostname "${hostname}".`, { cause: err });
    }
    if (addresses.length === 0) {
      throw new ExportNodeError('SSRF_BLOCKED', `Hostname "${hostname}" resolved to zero addresses.`);
    }
    for (const addr of addresses) {
      if (isPrivateOrReservedIp(addr)) {
        throw new ExportNodeError(
          'SSRF_BLOCKED',
          `Hostname "${hostname}" resolved to blocked private/reserved IP "${addr}".`
        );
      }
    }
  }

  return parsed;
}
