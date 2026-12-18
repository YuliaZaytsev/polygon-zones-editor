import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { polygonColor } from '../polygon-color';
import { ZoneListComponent } from './zone-list.component';

describe('ZoneListComponent', () => {
  let fixture: ComponentFixture<ZoneListComponent>;
  let host: HTMLElement;
  const events: (number | null)[] = [];
  const polygons = [
    { id: 9, name: 'Lane' },
    { id: 2, name: 'Lane' },
    { id: 37, name: '🚦'.repeat(80) },
    { id: 18, name: '<b>מעבר חציה</b>' },
  ].map((zone) => ({
    ...zone,
    points: [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 0, y: 10 },
    ],
  }));

  beforeEach(() => {
    events.length = 0;
    fixture = TestBed.createComponent(ZoneListComponent);
    fixture.componentRef.setInput('polygons', polygons);
    fixture.componentInstance.highlightChange.subscribe((id) => {
      events.push(id);
      fixture.componentRef.setInput('highlightedId', id);
    });
    fixture.detectChanges();
    const root: unknown = fixture.nativeElement;
    assert.instanceOf(root, HTMLElement);
    host = root;
  });

  function row(index: number) {
    const element = host.querySelectorAll('li')[index];
    assert.instanceOf(element, HTMLLIElement);
    return element;
  }

  function pointer(index: number, type: string, pointerType = 'mouse') {
    const event = new PointerEvent(type, { pointerType, cancelable: true });
    row(index).dispatchEvent(event);
    return event;
  }

  it('tracks rows by ID, with plain names in server order and matching color dots', () => {
    const rows = [...host.querySelectorAll('li')];
    const names = rows.map((item) => item.querySelector('bdi')?.textContent);
    expect(names).toEqual(polygons.map((p) => p.name));
    expect(host.querySelector('b')).toBeNull();
    polygons.forEach(({ id }, index) => {
      const dot = row(index).querySelector('[aria-hidden="true"]');
      assert.instanceOf(dot, HTMLElement);
      const style = document.createElement('span').style;
      style.backgroundColor = polygonColor(id);
      expect(dot.style.backgroundColor).toBe(style.backgroundColor);
    });
    fixture.componentRef.setInput('polygons', polygons.slice(1).reverse());
    fixture.componentRef.setInput('highlightedId', 2);
    fixture.detectChanges();
    expect(row(0)).toBe(rows[3]);
    expect(host.querySelector('.highlighted')).toBe(rows[1]);
  });

  it('emits the ID of the hovered row even for identical names', () => {
    pointer(1, 'pointerenter');
    pointer(1, 'pointerleave');
    pointer(0, 'pointerenter');
    pointer(0, 'pointercancel');
    expect(events).toEqual([2, null, 9, null]);
  });

  it('supports tab focus and restores focus after hover or hover after blur', () => {
    expect(row(0).tabIndex).toBe(0);
    row(0).focus();
    expect(events.at(-1)).toBe(9);
    pointer(1, 'pointerenter');
    pointer(1, 'pointermove');
    expect(events.at(-1)).toBe(2);
    pointer(1, 'pointerleave');
    expect(events.at(-1)).toBe(9);
    row(1).focus();
    expect(events.at(-1)).toBe(2);
    pointer(2, 'pointerenter');
    row(1).blur();
    expect(events.at(-1)).toBe(37);
    pointer(2, 'pointerleave');
    expect(events.at(-1)).toBeNull();
    row(0).focus();
    row(0).blur();
    expect(events.at(-1)).toBeNull();
  });

  it('keeps focus when scrolling changes the row under a stationary pointer', () => {
    pointer(0, 'pointerenter');
    row(2).focus();
    pointer(0, 'pointerleave');
    pointer(1, 'pointerenter');
    expect(events.at(-1)).toBe(37);
    pointer(1, 'pointermove');
    pointer(1, 'pointermove');
    expect(events).toEqual([9, 37, 37, 2]);
  });

  it('does not latch a highlight through touch hover or tap focus', () => {
    pointer(0, 'pointerenter', 'touch');
    expect(pointer(0, 'pointerdown', 'touch').defaultPrevented).toBe(true);
    pointer(0, 'pointerleave', 'touch');
    expect(events).toEqual([]);
  });
});
