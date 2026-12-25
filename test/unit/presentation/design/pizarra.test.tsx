import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SelectionBar } from '../../../../src/presentation/design/selection';
import { formatWeekday } from '../../../../src/presentation/design/format-date';

// Spec 012: what the redesign adds to the markup.

describe('formatWeekday', () => {
  it('names the local weekday of a session (FR-005)', () => {
    expect(formatWeekday('2026-12-25T18:00:00')).toBe('Fri');
    expect(formatWeekday('2026-12-27T00:05:00')).toBe('Sun');
  });
});

describe('SelectionBar', () => {
  function renderBar(selected: string[]) {
    render(
      <SelectionBar
        noun="session"
        selection={{
          active: true,
          stopped: false,
          selected: new Set(selected),
          start: () => {},
          stop: () => {},
          toggle: () => {},
        }}
        onDelete={() => {}}
      />,
    );
  }

  it('says the count as one sentence and shows Delete disabled at zero', () => {
    renderBar([]);
    expect(screen.getByText('0 sessions selected')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete' })).toBeDisabled();
  });

  it('keeps the singular noun for one selected item', () => {
    renderBar(['a']);
    expect(screen.getByText('1 session selected')).toBeInTheDocument();
  });
});
