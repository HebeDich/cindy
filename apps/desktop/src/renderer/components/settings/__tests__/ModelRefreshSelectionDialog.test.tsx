// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) =>
      options ? `${key}:${JSON.stringify(options)}` : key,
  }),
}));

import {
  ModelRefreshSelectionDialog,
  type ModelRefreshSelectionReview,
} from '../ModelRefreshSelectionDialog';
import { applySelectedModelRefresh } from '../../../../shared/modelRefreshSelection';
import type { CustomProviderConfig } from '@cindy/model-providers';

const review: ModelRefreshSelectionReview = {
  providerId: 'p1',
  providerName: 'Gateway',
  hasNewModels: true,
  suspicious: false,
  dataOwnerId: 'owner-1',
  ownerGeneration: 1,
  candidates: [
    { id: 'alpha-1', name: 'Alpha One', agents: ['codex'], added: true, model: { id: 'alpha-1', name: 'Alpha One' } },
    { id: 'beta-2', name: 'Beta Two', agents: ['codex'], added: true, model: { id: 'beta-2', name: 'Beta Two' } },
    { id: 'existing-9', name: 'Existing Nine', agents: ['codex'], added: false, model: { id: 'existing-9', name: 'Existing Nine' } },
  ],
  withdrawn: [{ id: 'gone-1', name: 'Gone One', agents: ['codex'] }],
};

describe('ModelRefreshSelectionDialog', () => {
  afterEach(cleanup);

  it('selects new models by default, filters by query and only adds the confirmed models', () => {
    const onConfirm = vi.fn();
    render(
      <ModelRefreshSelectionDialog
        review={review}
        saving={false}
        onCancel={vi.fn()}
        onConfirm={onConfirm}
      />,
    );
    const dialog = screen.getByRole('alertdialog');
    const confirm = within(dialog).getByRole('button', {
      name: /settings\.providers\.models\.picker\.confirm/,
    }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(false);
    expect(within(dialog).getByText('Existing Nine')).toBeTruthy();

    const alphaBox = within(dialog).getByText('Alpha One').closest('label')!.querySelector('input') as HTMLInputElement;
    expect(alphaBox.checked).toBe(true);

    fireEvent.click(alphaBox);
    fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'beta' } });
    expect(within(dialog).queryByText('Alpha One')).toBeNull();
    expect(within(dialog).getByText('Beta Two')).toBeTruthy();

    fireEvent.click(within(dialog).getByText('settings.providers.models.picker.selectFiltered'));
    expect(confirm.disabled).toBe(false);

    fireEvent.click(confirm);
    expect(onConfirm).toHaveBeenCalledTimes(1);
    const [selectedIds, removedIds] = onConfirm.mock.calls[0] as [string[], string[]];
    expect(selectedIds).toEqual(['beta-2']);
    expect(removedIds).toEqual(['gone-1']);
  });

  it('supports clearing selection and selecting filtered models in multiple steps', () => {
    const onConfirm = vi.fn();
    render(
      <ModelRefreshSelectionDialog
        review={review}
        saving={false}
        onCancel={vi.fn()}
        onConfirm={onConfirm}
      />,
    );
    const dialog = screen.getByRole('alertdialog');
    fireEvent.click(within(dialog).getByText('settings.providers.models.picker.clearSelection'));
    const confirm = within(dialog).getByRole('button', {
      name: /settings\.providers\.models\.picker\.confirm/,
    }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(false);

    fireEvent.click(within(dialog).getByText('Gone One'));
    fireEvent.click(within(dialog).getByText('Alpha One'));
    fireEvent.click(confirm);
    expect(onConfirm).toHaveBeenLastCalledWith(['alpha-1'], []);

    fireEvent.click(within(dialog).getByText('settings.providers.models.picker.clearSelection'));
    fireEvent.click(within(dialog).getByText('Beta Two'));
    fireEvent.click(confirm);
    expect(onConfirm).toHaveBeenLastCalledWith(['beta-2'], []);
  });

  it('merges only selected models into the matching runtimes and never removes models still returned upstream', () => {
    const current: CustomProviderConfig = {
      id: 'p1',
      name: 'Gateway',
      runtimes: {
        codex: { baseUrl: 'https://gw.example/v1', models: [
          { id: 'existing', name: 'Existing', defaultEnabled: false },
          { id: 'old-gone', name: 'Old Gone', listedUpstream: true },
          { id: 'manual', name: 'Manual' },
        ] },
        pi: { baseUrl: 'https://gw.example/v1', models: [
          { id: 'existing', name: 'Existing', defaultEnabled: false },
          { id: 'old-gone', name: 'Old Gone', listedUpstream: true },
        ] },
      },
    };
    const request: CustomProviderConfig = structuredClone(current);
    request.runtimes.codex!.models.push(
      { id: 'new-a', name: 'New A' },
      { id: 'new-b', name: 'New B' },
    );
    const result = applySelectedModelRefresh(
      current,
      request,
      ['new-a'],
      { codex: ['old-gone', 'existing', 'manual'], pi: ['old-gone'] },
      { codex: ['existing', 'new-a', 'new-b'], pi: ['existing', 'old-gone'] },
    );
    expect(result.config.runtimes.codex!.models.map((m) => m.id).sort()).toEqual(['existing', 'manual', 'new-a']);
    expect(result.config.runtimes.codex!.models.find((m) => m.id === 'existing')?.defaultEnabled).toBe(false);
    expect(result.config.runtimes.pi!.models.map((m) => m.id)).toEqual(['existing', 'old-gone']);
    expect(result.removed).toEqual([{ agent: 'codex', modelId: 'old-gone' }]);
  });
});
