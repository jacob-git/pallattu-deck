export interface NavDropdownConfig {
  trigger: HTMLButtonElement;
  menu: HTMLElement;
}

export interface NavDropdownController {
  closeAll: () => void;
}

function getMenuItems(menu: HTMLElement): HTMLButtonElement[] {
  return Array.from(menu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([disabled])'));
}

export function initNavDropdowns(configs: NavDropdownConfig[]): NavDropdownController {
  const closeMenu = (cfg: NavDropdownConfig, restoreFocus = false): void => {
    const wasOpen = !cfg.menu.hidden;
    cfg.menu.hidden = true;
    cfg.trigger.setAttribute('aria-expanded', 'false');
    cfg.trigger.classList.remove('open');
    if (restoreFocus && wasOpen) {
      cfg.trigger.focus();
    }
  };

  const closeAll = (): void => {
    for (const cfg of configs) {
      closeMenu(cfg, false);
    }
  };

  const openMenu = (cfg: NavDropdownConfig, focusTarget?: 'first' | 'last' | 'active'): void => {
    for (const other of configs) {
      if (other !== cfg) {
        closeMenu(other, false);
      }
    }
    cfg.menu.hidden = false;
    cfg.trigger.setAttribute('aria-expanded', 'true');
    cfg.trigger.classList.add('open');

    if (!focusTarget) return;
    const items = getMenuItems(cfg.menu);
    if (items.length === 0) return;

    if (focusTarget === 'last') {
      items[items.length - 1]?.focus();
      return;
    }
    if (focusTarget === 'active') {
      const activeItem = items.find((el) => el.classList.contains('active'));
      (activeItem ?? items[0])?.focus();
      return;
    }
    items[0]?.focus();
  };

  for (const cfg of configs) {
    cfg.trigger.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (cfg.menu.hidden) {
        openMenu(cfg);
      } else {
        closeMenu(cfg, false);
      }
    });

    cfg.trigger.addEventListener('keydown', (ev) => {
      if (ev.key === 'ArrowDown' || ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        openMenu(cfg, 'active');
      } else if (ev.key === 'ArrowUp') {
        ev.preventDefault();
        openMenu(cfg, 'last');
      } else if (ev.key === 'Escape' && !cfg.menu.hidden) {
        ev.preventDefault();
        closeMenu(cfg, true);
      }
    });

    cfg.menu.addEventListener('keydown', (ev) => {
      const items = getMenuItems(cfg.menu);
      if (items.length === 0) return;
      const idx = items.indexOf(document.activeElement as HTMLButtonElement);

      if (ev.key === 'ArrowDown') {
        ev.preventDefault();
        const nextIdx = idx < 0 ? 0 : (idx + 1) % items.length;
        items[nextIdx]?.focus();
      } else if (ev.key === 'ArrowUp') {
        ev.preventDefault();
        const prevIdx = idx <= 0 ? items.length - 1 : idx - 1;
        items[prevIdx]?.focus();
      } else if (ev.key === 'Home') {
        ev.preventDefault();
        items[0]?.focus();
      } else if (ev.key === 'End') {
        ev.preventDefault();
        items[items.length - 1]?.focus();
      } else if (ev.key === 'Escape') {
        ev.preventDefault();
        closeMenu(cfg, true);
      } else if (ev.key === 'Tab') {
        closeAll();
      }
    });

    cfg.menu.addEventListener('click', (ev) => {
      const item = (ev.target as HTMLElement).closest('[role="menuitem"]');
      if (item) {
        closeAll();
      }
    });
  }

  document.addEventListener('click', (ev) => {
    const target = ev.target as Node | null;
    if (!target) return;
    const insideAny = configs.some(
      (cfg) => cfg.trigger.contains(target) || cfg.menu.contains(target)
    );
    if (!insideAny) {
      closeAll();
    }
  });

  return { closeAll };
}
