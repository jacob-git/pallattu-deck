import { describe, expect, it } from 'vitest';
import {
  ExportNodeError,
  isPrivateOrReservedIp,
  matchesHostPattern,
  validateSafeUrl,
} from '@pallattu/export/node';

describe('@pallattu/export/node SSRF validation', () => {
  it('classifies IPv4 and IPv6 private, loopback, metadata, and public addresses accurately', () => {
    for (const priv of [
      '127.0.0.1',
      '127.255.0.1',
      '10.0.0.1',
      '172.16.0.1',
      '172.31.255.254',
      '192.168.1.10',
      '169.254.169.254',
      '100.64.0.5',
      '0.0.0.0',
      '224.0.0.1',
      '::1',
      '::',
      'fe80::1',
      'fc00::1',
      'fd12:3456:789a::1',
      '::ffff:127.0.0.1',
      '::ffff:169.254.169.254',
      '::ffff:7f00:1',
    ]) {
      expect(isPrivateOrReservedIp(priv)).toBe(true);
    }

    for (const pub of ['93.184.216.34', '8.8.8.8', '1.1.1.1', '172.32.0.1', '2606:4700:4700::1111']) {
      expect(isPrivateOrReservedIp(pub)).toBe(false);
    }
  });

  it('matches exact and wildcard host patterns cleanly', () => {
    expect(matchesHostPattern('app.example.com', 'app.example.com')).toBe(true);
    expect(matchesHostPattern('sub.app.example.com', '*.example.com')).toBe(true);
    expect(matchesHostPattern('example.com', '*.example.com')).toBe(false);
    expect(matchesHostPattern('evil-example.com', '*.example.com')).toBe(false);
  });

  it('blocks dangerous protocols, credentials, localhost, metadata IPs, and DNS rebinding', async () => {
    await expect(validateSafeUrl('file:///etc/passwd')).rejects.toThrow(ExportNodeError);
    await expect(validateSafeUrl('http://example.com/report')).rejects.toThrow(/Protocol "http:" is blocked/);
    await expect(validateSafeUrl('https://user:pass@example.com/')).rejects.toThrow(/credentials/);
    await expect(validateSafeUrl('https://localhost/admin')).rejects.toThrow(/blocked/);
    await expect(validateSafeUrl('https://169.254.169.254/latest/meta-data/')).rejects.toThrow(/blocked/);
    await expect(validateSafeUrl('https://[::1]/')).rejects.toThrow(/blocked/);

    // DNS rebinding simulation: public-looking domain resolving to private IP
    await expect(
      validateSafeUrl('https://rebind.example.com/report', {
        resolveHostIps: async () => ['93.184.216.34', '10.0.0.5'],
      })
    ).rejects.toThrow(/resolved to blocked private\/reserved IP/);
  });

  it('enforces allowedHosts/blockedHosts and allows opted-in public or local URLs', async () => {
    const ok = await validateSafeUrl('https://reports.example.com/q4', {
      allowedHosts: ['*.example.com'],
      resolveHostIps: async () => ['93.184.216.34'],
    });
    expect(ok.hostname).toBe('reports.example.com');

    await expect(
      validateSafeUrl('https://other.org/q4', {
        allowedHosts: ['*.example.com'],
        resolveHostIps: async () => ['93.184.216.34'],
      })
    ).rejects.toThrow(/not in allowedHosts/);

    await expect(
      validateSafeUrl('https://secret.example.com/q4', {
        allowedHosts: ['*.example.com'],
        blockedHosts: ['secret.example.com'],
        resolveHostIps: async () => ['93.184.216.34'],
      })
    ).rejects.toThrow(/explicitly blocked/);

    const localOptIn = await validateSafeUrl('http://127.0.0.1:4173/test', {
      allowHttp: true,
      allowPrivateNetworks: true,
    });
    expect(localOptIn.port).toBe('4173');
  });
});
