import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import graveyard from '../../../packages/pipe-schema/examples/graveyard-shift-ai-news.json';
import okResult from '../tests/fixtures/run/graveyard-ok.json';
import { App } from './App';
import { FieldMapField } from './components/panel/fields/FieldMapField';
import { KeyValueField } from './components/panel/fields/KeyValueField';
import { OpsListField } from './components/panel/fields/OpsListField';
import { PreviewList } from './components/panel/PreviewList';
import { serialize } from './editor/draft';
import { autoLayout } from './editor/layout';
import { useEditorStore } from './editor/store';
import { fieldMeta, type Pipe } from './pipe/schema';
import { useRunStore } from './run/store';
import { useReducedMotion } from './theme/useReducedMotion';

function ReducedMotionProbe() {
  const reduced = useReducedMotion();
  return <div data-testid="rm-probe">{reduced ? 'reduced' : 'full'}</div>;
}

describe('App & top-level components coverage', () => {
  beforeEach(() => {
    window.localStorage.clear();
    useRunStore.getState().reset();
    vi.restoreAllMocks();

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/api/pipes')) {
        return new Response(
          JSON.stringify({
            pipes: [
              {
                id: 'graveyard-shift-ai-news',
                name: 'Graveyard Shift AI News',
                description: 'Whispers of AI.',
                example: true,
                nodeCount: 8,
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/api/pipes/graveyard-shift-ai-news')) {
        return new Response(JSON.stringify(graveyard), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.endsWith('/api/pipes/run')) {
        return new Response(JSON.stringify(okResult), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('{}', { status: 404 });
    });
  });

  it('renders App, loads example via ExamplePicker, runs via RunButton, displays FogOverlay/Announcer/ServiceBanner, and handles Palette/New/ConfirmDialog/FileMenu', async () => {
    render(<App />);
    render(<ReducedMotionProbe />);
    expect(screen.getByTestId('rm-probe')).toHaveTextContent('full');

    // Wait for example picker to load graveyard
    await waitFor(() => {
      expect(useEditorStore.getState().pipe.id).toBe('graveyard-shift-ai-news');
    });

    // Edit pipe name in TopBar
    const nameInput = screen.getByLabelText('Pipe name');
    fireEvent.change(nameInput, { target: { value: 'My Haunted Pipe' } });
    expect(useEditorStore.getState().pipe.name).toBe('My Haunted Pipe');

    // Toggle Live preview checkbox
    const liveCheckbox = screen.getByLabelText('Live preview');
    fireEvent.click(liveCheckbox);
    expect(useEditorStore.getState().livePreview).toBe(false);

    // Click Tidy up on PipeCanvas
    const tidyBtn = screen.getByRole('button', { name: 'Tidy up' });
    fireEvent.click(tidyBtn);

    // Click Run button -> runs pipe
    const runBtn = screen.getByRole('button', { name: /Run/i });
    fireEvent.click(runBtn);

    await waitFor(() => {
      expect(screen.getByTestId('status-announcer')).toHaveTextContent(/Pipe finished/i);
    });

    // Click a Palette item to add a node
    const palette = screen.getByRole('complementary', {
      name: 'Summoning circle',
    });
    const limitBtn = palette.querySelector('button');
    if (limitBtn) {
      fireEvent.click(limitBtn);
    }

    // Open an item in OutputRegion -> opens ItemDialog -> close it
    const openBtns = screen.getAllByRole('button', { name: 'Open item' });
    fireEvent.click(openBtns[0]!);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });

    // ServiceBanner cooldown & dismiss
    useRunStore.getState().setCooldown({
      kind: 'rate_limited',
      message: 'Too many summonings — wait 5s',
      retryAt: Date.now() + 5000,
    });
    await waitFor(() => {
      expect(screen.getByTestId('service-banner')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss error' }));

    // New button -> opens ConfirmDialog (since dirtySinceLoad is true) -> Cancel then Confirm
    fireEvent.click(screen.getByRole('button', { name: 'New' }));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'New' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start new' }));
    expect(useEditorStore.getState().pipe.id).toBe('untitled-pipe');

    // FileMenu Import valid file & invalid file
    const fileInput = screen.getByLabelText('Import pipe file') as HTMLInputElement;
    const validEnv = serialize({
      pipe: graveyard as unknown as Pipe,
      layout: autoLayout(graveyard as unknown as Pipe),
    });
    const validFile = new File([validEnv], 'test.pipe.json', {
      type: 'application/json',
    });
    fireEvent.change(fileInput, { target: { files: [validFile] } });
    await waitFor(() => {
      expect(useEditorStore.getState().pipe.id).toBe('graveyard-shift-ai-news');
    });

    const badFile = new File(['not json'], 'bad.json', {
      type: 'application/json',
    });
    fireEvent.change(fileInput, { target: { files: [badFile] } });
    await waitFor(() => {
      expect(screen.getByTestId('canvas-toast')).toBeInTheDocument();
    });
  }, 15000);

  it('renders complex field widgets (FieldMapField, KeyValueField, OpsListField) and PreviewList', () => {
    const fieldMapMeta = fieldMeta('#/$defs/SourceJsonConfig/properties/fields')!;
    const kvMeta = fieldMeta('#/$defs/SourceJsonConfig/properties/extraPaths')!;
    const opsMeta = fieldMeta('#/$defs/MapConfig/properties/ops')!;

    const onFieldMapChange = vi.fn();
    const onKvChange = vi.fn();
    const onOpsChange = vi.fn();

    render(
      <div>
        <FieldMapField
          id="fm-1"
          meta={fieldMapMeta}
          value={{ title: 'headline', link: 'url' }}
          onChange={onFieldMapChange}
        />
        <KeyValueField
          id="kv-1"
          meta={kvMeta}
          value={{ author: 'meta.author' }}
          onChange={onKvChange}
        />
        <OpsListField
          id="ops-1"
          meta={opsMeta}
          value={[
            { rename: { from: 'old', to: 'new' } },
            { copy: { from: 'a', to: 'b' } },
            { set: { field: 'tag', value: 'ai' } },
            { remove: { field: 'raw' } },
          ]}
          onChange={onOpsChange}
        />
        <PreviewList
          items={[
            {
              title: 'Preview Item 1',
              link: 'https://example.com/1',
              summary: 'Summary text',
              published: '2026-10-31T00:00:00Z',
            },
          ]}
          stale={false}
        />
      </div>,
    );

    // Trigger changes in FieldMapField
    const titleMapping = screen.getByLabelText('title');
    fireEvent.change(titleMapping, { target: { value: 'data.title' } });
    expect(onFieldMapChange).toHaveBeenCalled();

    // Trigger add & remove in KeyValueField
    fireEvent.click(screen.getByRole('button', { name: /\+ Add path/i }));
    expect(onKvChange).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Remove author' }));

    // Trigger add, move, change & remove in OpsListField
    fireEvent.click(screen.getByRole('button', { name: /\+ Add op/i }));
    expect(onOpsChange).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Move op 1 down' }));
    fireEvent.change(screen.getByLabelText('Operation 1 type'), {
      target: { value: 'set' },
    });
    fireEvent.change(screen.getByLabelText('Op 1 from'), {
      target: { value: 'updatedFrom' },
    });
    fireEvent.change(screen.getByLabelText('Op 1 to'), {
      target: { value: 'updatedTo' },
    });
    fireEvent.change(screen.getByLabelText('Op 3 field'), {
      target: { value: 'updatedField' },
    });
    fireEvent.change(screen.getByLabelText('Op 3 value'), {
      target: { value: 'updatedValue' },
    });
    fireEvent.change(screen.getByLabelText('Op 4 field'), {
      target: { value: 'updatedRemove' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Remove op 1' }));

    expect(screen.getByText('Preview Item 1')).toBeInTheDocument();
  });
});
