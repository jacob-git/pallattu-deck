export interface RowDragParams {
  rowKey: string;
  rowLabel: string;
  viewportEl: HTMLElement;
  onMoveRowTo: (sourceRowKey: string, targetRowKey: string) => void;
}

export function attachRowDragHandle(handleEl: HTMLElement, params: RowDragParams): void {
  handleEl.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return;
    ev.stopPropagation();
    ev.preventDefault();

    const startY = ev.clientY;
    let dragging = false;
    let ghost: HTMLElement | null = null;
    let dropLine: HTMLElement | null = null;
    let targetKey: string | null = null;

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      ghost?.remove();
      dropLine?.remove();
    };

    const onMove = (moveEv: PointerEvent) => {
      if (!dragging) {
        if (Math.abs(moveEv.clientY - startY) < 4) return;
        dragging = true;
        ghost = document.createElement('div');
        ghost.textContent = params.rowLabel;
        ghost.style.cssText = [
          'position:fixed',
          'pointer-events:none',
          'z-index:90',
          'padding:3px 8px',
          'border-radius:4px',
          'font-size:12px',
          'background:var(--pd-accent, #2563eb)',
          'color:var(--pd-accent-text, #ffffff)',
          'box-shadow:0 4px 12px rgba(15,23,42,0.2)',
        ].join(';');
        dropLine = document.createElement('div');
        dropLine.style.cssText = [
          'position:fixed',
          'pointer-events:none',
          'z-index:89',
          'height:2px',
          'background:var(--pd-accent, #2563eb)',
        ].join(';');
        document.body.append(ghost, dropLine);
      }

      if (ghost) {
        ghost.style.left = `${moveEv.clientX + 12}px`;
        ghost.style.top = `${moveEv.clientY - 10}px`;
      }

      const rows = Array.from(
        params.viewportEl.querySelectorAll<HTMLElement>('[role="row"][data-pt-row-key]')
      );
      if (rows.length === 0 || !dropLine) return;

      let chosen: HTMLElement | null = null;
      let after = false;
      for (const r of rows) {
        const rect = r.getBoundingClientRect();
        if (moveEv.clientY >= rect.top && moveEv.clientY <= rect.bottom) {
          chosen = r;
          after = moveEv.clientY > rect.top + rect.height / 2;
          break;
        }
      }
      if (!chosen) {
        const first = rows[0]!;
        const last = rows[rows.length - 1]!;
        if (moveEv.clientY < first.getBoundingClientRect().top) {
          chosen = first;
          after = false;
        } else {
          chosen = last;
          after = true;
        }
      }
      targetKey = chosen.dataset.ptRowKey ?? null;
      const rect = chosen.getBoundingClientRect();
      dropLine.style.left = `${rect.left}px`;
      dropLine.style.width = `${rect.width}px`;
      dropLine.style.top = `${after ? rect.bottom - 1 : rect.top - 1}px`;
    };

    const onUp = () => {
      const wasDragging = dragging;
      const target = targetKey;
      cleanup();
      if (wasDragging && target && target !== params.rowKey) {
        params.onMoveRowTo(params.rowKey, target);
      }
    };

    const onCancel = () => cleanup();
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  });
}
