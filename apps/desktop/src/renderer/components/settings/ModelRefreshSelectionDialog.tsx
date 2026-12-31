import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle } from 'lucide-react';

import type { AgentKind, DiscoveredModel } from '@cindy/model-providers';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { SearchInput } from '@/components/ui/search-input';

export interface ModelRefreshCandidate {
  id: string;
  name: string;
  agents: AgentKind[];
  added: boolean;
  model: DiscoveredModel;
}

export interface WithdrawnCandidate {
  id: string;
  name: string;
  agents: AgentKind[];
}

export interface ModelRefreshSelectionReview {
  providerId: string;
  providerName: string;
  candidates: ModelRefreshCandidate[];
  withdrawn: WithdrawnCandidate[];
  suspicious: boolean;
  dataOwnerId: string | null;
  ownerGeneration: number | null;
  hasNewModels: boolean;
}

export function ModelRefreshSelectionDialog({
  review,
  saving,
  onCancel,
  onConfirm,
}: {
  review: ModelRefreshSelectionReview | null;
  saving: boolean;
  onCancel: () => void;
  onConfirm: (selectedIds: string[], removedIds: string[]) => void;
}) {
  const { t } = useTranslation();
  const listId = useId();
  const confirmingRef = useRef(false);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    setQuery('');
    setSelected(new Set(review?.candidates.filter((item) => item.added).map((item) => item.id) ?? []));
    setRemoved(new Set(review?.suspicious ? [] : review?.withdrawn.map((model) => model.id) ?? []));
  }, [review]);

  const shownRef = useRef<ModelRefreshSelectionReview | null>(null);
  if (review) shownRef.current = review;
  const shown = review ?? shownRef.current;
  const candidates = shown?.candidates ?? [];
  const withdrawn = shown?.withdrawn ?? [];
  const newCandidates = candidates.filter((item) => item.added);
  const normalizedQuery = query.trim().toLowerCase();
  const visibleCandidates = normalizedQuery
    ? candidates.filter((item) => item.id.toLowerCase().includes(normalizedQuery)
      || item.name.toLowerCase().includes(normalizedQuery))
    : candidates;
  const visibleNew = visibleCandidates.filter((item) => item.added);
  const allVisibleNewSelected = visibleNew.length > 0 && visibleNew.every((item) => selected.has(item.id));
  const changedCount = selected.size + removed.size;

  const toggleSelected = (id: string, checked: boolean) => {
    setSelected((previous) => {
      const next = new Set(previous);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  return (
    <ConfirmDialog
      open={review !== null}
      onOpenChange={(open) => {
        if (open) return;
        if (confirmingRef.current) {
          confirmingRef.current = false;
          return;
        }
        if (!saving) onCancel();
      }}
      title={t('settings.providers.models.picker.heading', { provider: shown?.providerName ?? '' })}
      description={shown?.hasNewModels
        ? t('settings.providers.models.picker.intro_select')
        : t('settings.providers.models.picker.intro_upToDate')}
      maxWidth={560}
      contentSelectable
      loading={saving}
      confirmDisabled={changedCount === 0}
      confirmText={t('settings.providers.models.picker.confirm', { count: selected.size })}
      cancelText={t('commonUi.confirmDialog.cancel')}
      onCancel={onCancel}
      onConfirm={() => {
        confirmingRef.current = true;
        onConfirm(
          newCandidates.filter((item) => selected.has(item.id)).map((item) => item.id),
          withdrawn.filter((item) => removed.has(item.id)).map((item) => item.id),
        );
      }}
      content={
        <div className="mt-3 flex flex-col gap-3">
          {shown?.hasNewModels && (
          <SearchInput
            data-settings-search-action="Filter the fetched provider models by name or ID"
            value={query}
            onChange={setQuery}
            onClear={() => setQuery('')}
            placeholder={t('settings.providers.models.picker.searchPlaceholder')}
            aria-label={t('settings.providers.models.picker.searchPlaceholder')}
            disabled={saving}
          />
          )}
          {shown?.hasNewModels && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-13 text-[var(--text-secondary)]">
            <span className="tabular-nums">
              {t('settings.providers.models.picker.selected', {
                count: selected.size,
                total: newCandidates.length,
              })}
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="xs"
                disabled={saving || visibleNew.length === 0}
                data-settings-search-action="Select all filtered new models for addition"
                onClick={() => {
                  setSelected((previous) => new Set([...previous, ...visibleNew.map((item) => item.id)]));
                }}
              >
                {t('settings.providers.models.picker.selectFiltered')}
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="xs"
                disabled={saving || selected.size === 0}
                data-settings-search-action="Clear all selected new models"
                onClick={() => setSelected(new Set())}
              >
                {t('settings.providers.models.picker.clearSelection')}
              </Button>
              <label className="flex min-h-8 cursor-pointer items-center gap-2">
                <Checkbox
                  data-settings-search-action="Toggle all filtered new models"
                  aria-controls={listId}
                  checked={allVisibleNewSelected}
                  indeterminate={visibleNew.some((item) => selected.has(item.id)) && !allVisibleNewSelected}
                  disabled={saving || visibleNew.length === 0}
                  onChange={(event) => {
                    const checked = event.currentTarget.checked;
                    setSelected((previous) => {
                      const next = new Set(previous);
                      for (const item of visibleNew) {
                        if (checked) next.add(item.id);
                        else next.delete(item.id);
                      }
                      return next;
                    });
                  }}
                />
                {t('settings.providers.models.picker.selectAll')}
              </label>
            </div>
          </div>
          )}
          {shown?.hasNewModels && (visibleCandidates.length === 0 ? (
            <p className="rounded-xl border border-[var(--border-default)] px-3 py-6 text-center text-13 text-[var(--text-secondary)]">
              {normalizedQuery
              ? t('settings.providers.models.picker.empty_search')
              : t('settings.providers.models.picker.empty_upstream')}
            </p>
          ) : (
            <ul
              id={listId}
              className="max-h-[min(42vh,320px)] overflow-y-auto rounded-xl border border-[var(--border-default)] py-1"
            >
              {visibleCandidates.map((item) => (
                <li key={item.id}>
                  {item.added ? (
                    <label className="flex min-h-10 cursor-pointer items-center gap-3 rounded-lg px-3 py-1.5 hover:bg-[var(--surface-hover)]">
                      <Checkbox
                        data-settings-search-action="Choose whether this fetched model is added to the provider"
                        checked={selected.has(item.id)}
                        disabled={saving}
                        onChange={(event) => toggleSelected(item.id, event.currentTarget.checked)}
                      />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="break-words text-13 text-[var(--text-primary)]">{item.name}</span>
                        {item.id !== item.name && (
                          <span className="break-all text-12 text-[var(--text-tertiary)]">{item.id}</span>
                        )}
                      </span>
                    </label>
                  ) : (
                    <div className="flex min-h-10 items-center gap-3 rounded-lg px-3 py-1.5">
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="break-words text-13 text-[var(--text-secondary)]">{item.name}</span>
                        {item.id !== item.name && (
                          <span className="break-all text-12 text-[var(--text-tertiary)]">{item.id}</span>
                        )}
                      </span>
                      <span className="shrink-0 text-12 text-[var(--text-tertiary)]">
                        {t('settings.providers.models.picker.alreadyAdded')}
                      </span>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          ))}
          {withdrawn.length > 0 && (
            <div className="flex flex-col gap-2 rounded-xl border border-[var(--border-default)] p-3">
              {shown?.suspicious && (
                <div role="note" className="flex items-start gap-2 text-12 text-[var(--text-primary)]">
                  <AlertTriangle size={14} aria-hidden className="mt-0.5 shrink-0 text-[var(--warning-fg)]" />
                  <span>{t('settings.providers.models.withdrawn.suspicious')}</span>
                </div>
              )}
              <p className="text-12 font-medium text-[var(--text-primary)]">
                {t('settings.providers.models.picker.withdrawnHeading', { count: withdrawn.length })}
              </p>
              <ul className="flex max-h-36 flex-col overflow-y-auto">
                {withdrawn.map((model) => (
                  <li key={model.id}>
                    <label className="flex min-h-9 cursor-pointer items-center gap-3 rounded-lg px-1 py-1 hover:bg-[var(--surface-hover)]">
                      <Checkbox
                        data-settings-search-action="Choose whether this withdrawn model is removed from the connection"
                        checked={removed.has(model.id)}
                        disabled={saving}
                        onChange={(event) => {
                          const checked = event.currentTarget.checked;
                          setRemoved((previous) => {
                            const next = new Set(previous);
                            if (checked) next.add(model.id);
                            else next.delete(model.id);
                            return next;
                          });
                        }}
                      />
                      <span className="flex min-w-0 flex-col">
                        <span className="break-words text-13 text-[var(--text-primary)]">{model.name}</span>
                        {model.id !== model.name && (
                          <span className="break-all text-12 text-[var(--text-tertiary)]">{model.id}</span>
                        )}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              <p className="text-12 text-[var(--text-secondary)]">
                {t('settings.providers.models.picker.removalSelected', { count: removed.size })}
              </p>
            </div>
          )}
        </div>
      }
    />
  );
}
