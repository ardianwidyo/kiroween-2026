import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import graveyard from '../../../../../packages/pipe-schema/examples/graveyard-shift-ai-news.json';
import { useEditorStore } from '../../editor/store';
import { useRunStore } from '../../run/store';
import { CATALOG } from '../../pipe/catalog';
import { fieldMeta, type Pipe } from '../../pipe/schema';
import { SidePanel } from './SidePanel';

const examplePipe = graveyard as unknown as Pipe;

describe('SidePanel editing', () => {
  beforeEach(() => {
    useRunStore.getState().reset();
    useEditorStore.getState().replaceDocument({ pipe: structuredClone(examplePipe), layout: {} });
  });

  it('renders fields with label and help text from fieldMeta for selected node', () => {
    useEditorStore.getState().select({ kind: 'node', id: 'top10' });
    render(<SidePanel />);

    const countSpec = CATALOG.limit.fields[0]!;
    const meta = fieldMeta(countSpec.schemaPointer)!;

    expect(screen.getByLabelText(meta.label)).toBeInTheDocument();
    expect(screen.getByText(meta.description)).toBeInTheDocument();
  });

  it('hides value when filter op is dateBetween via showWhen', () => {
    useEditorStore.getState().select({ kind: 'node', id: 'ai' });
    render(<SidePanel />);

    expect(screen.getByLabelText('Value')).toBeInTheDocument();

    const opSelect = screen.getByLabelText('Op');
    fireEvent.change(opSelect, { target: { value: 'dateBetween' } });

    expect(screen.queryByLabelText('Value')).toBeNull();
    expect(screen.getByLabelText('From')).toBeInTheDocument();
    expect(screen.getByLabelText('To')).toBeInTheDocument();
  });

  it('shows Ajv message next to limit count when -1 is entered and marks the node invalid', () => {
    useEditorStore.getState().select({ kind: 'node', id: 'top10' });
    render(<SidePanel />);

    const countInput = screen.getByLabelText('Count');
    fireEvent.change(countInput, { target: { value: '-1' } });

    expect(screen.getByText(/must be >= 0/i)).toBeInTheDocument();
    expect(screen.getByText('Needs attention')).toBeInTheDocument();
  });

  it('updates node label in the store when edited', () => {
    useEditorStore.getState().select({ kind: 'node', id: 'hn' });
    render(<SidePanel />);

    const labelInput = screen.getByLabelText('Label');
    fireEvent.change(labelInput, { target: { value: 'Spooky News' } });

    const hnNode = useEditorStore.getState().pipe.nodes.find((n) => n.id === 'hn');
    expect(hnNode?.label).toBe('Spooky News');
  });

  it('reorders inputs in the merge Connections section', () => {
    useEditorStore.getState().select({ kind: 'node', id: 'merge' });
    render(<SidePanel />);

    const moveDownBtn = screen.getByRole('button', {
      name: /Move Hacker News down/i,
    });
    fireEvent.click(moveDownBtn);

    const mergeInputs = useEditorStore
      .getState()
      .pipe.edges.filter((e) => e.to === 'merge')
      .map((e) => e.from);
    expect(mergeInputs).toEqual(['arxiv', 'hn']);
  });
});
