import { describe, expect, it, vi } from 'vitest';
import { ElementPicker } from '../src/core/element-picker';

describe('ElementPicker', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('mounts Shadow DOM overlay, steps parent/child via arrow keys, and resolves picked element', async () => {
    const outer = document.createElement('section');
    outer.id = 'chat-wrapper';
    const inner = document.createElement('div');
    inner.className = 'message-box';
    outer.appendChild(inner);
    document.body.appendChild(outer);

    document.elementFromPoint = vi.fn().mockReturnValue(inner);

    const picker = new ElementPicker(document, window);
    const promise = picker.start();

    expect(picker.isActive()).toBe(true);
    const host = document.getElementById('floatpane-element-picker-host');
    expect(host?.shadowRoot).not.toBeNull();

    document.dispatchEvent(new MouseEvent('mousemove', { clientX: 50, clientY: 50, bubbles: true }));
    expect(picker.getCurrentTarget()).toBe(inner);

    // ArrowUp widens to parent
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    expect(picker.getCurrentTarget()).toBe(outer);

    // ArrowDown narrows back to child
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(picker.getCurrentTarget()).toBe(inner);

    // Click selects current target and removes overlay
    inner.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    const picked = await promise;
    expect(picked).toBe(inner);
    expect(picker.isActive()).toBe(false);
    expect(document.getElementById('floatpane-element-picker-host')).toBeNull();
  });

  it('shows iframe warning when targeting an element containing an iframe and cancels on Escape', async () => {
    const container = document.createElement('div');
    const frame = document.createElement('iframe');
    container.appendChild(frame);
    document.body.appendChild(container);

    document.elementFromPoint = vi.fn().mockReturnValue(container);

    const picker = new ElementPicker(document, window);
    const promise = picker.start();

    document.dispatchEvent(new MouseEvent('mousemove', { clientX: 20, clientY: 20, bubbles: true }));
    const host = document.getElementById('floatpane-element-picker-host');
    const highlight = host?.shadowRoot?.querySelector<HTMLElement>('.fp-highlight');
    expect(highlight?.dataset.iframe).toBe('true');
    expect(host?.shadowRoot?.querySelector('.fp-hud')).toBeNull();
    expect(host?.shadowRoot?.querySelector('.fp-inline-bar')).not.toBeNull();
    expect(host?.shadowRoot?.querySelector('.fp-tag-warn')?.textContent).toContain('iframe');

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    const result = await promise;
    expect(result).toBeNull();
    expect(picker.isActive()).toBe(false);
  });
});
