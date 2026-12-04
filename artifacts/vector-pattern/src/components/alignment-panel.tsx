import { useState } from 'react';
import { AlignCenter, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignStartHorizontal, AlignStartVertical, Crosshair } from 'lucide-react';
import type { Alignment, AlignmentTarget } from '@/lib/alignment';
import type { EditorApi } from '@/hooks/use-editor';
import { Btn, Hint, Section, Segmented } from '@/components/ui-kit';

const AlignmentTargetControl = Segmented<AlignmentTarget>;

const choices = [
  { value: 'left', label: 'Left', icon: AlignStartVertical },
  { value: 'h-center', label: 'H centre', icon: AlignCenter },
  { value: 'right', label: 'Right', icon: AlignEndVertical },
  { value: 'top', label: 'Top', icon: AlignStartHorizontal },
  { value: 'v-center', label: 'V centre', icon: AlignCenterVertical },
  { value: 'bottom', label: 'Bottom', icon: AlignEndHorizontal },
] as const;

export function AlignmentPanel({ ed }: { ed: EditorApi }) {
  const [target, setTarget] = useState<AlignmentTarget>('selection');
  const disabled = !ed.roots.length || (target === 'selection' && ed.roots.length < 2);
  const align = (mode: Alignment) => ed.actions.align(mode, target);
  return (
    <Section title="Alignment" testId="panel-alignment">
      <AlignmentTargetControl
        value={target}
        onChange={setTarget}
        testId="toggle-align-target"
        options={[{ value: 'selection', label: 'Each other' }, { value: 'work-area', label: 'Work area' }]}
      />
      <div className="grid grid-cols-3 gap-1.5">
        {choices.map(({ value, label, icon: Icon }) => (
          <Btn key={value} testId={`button-align-${value}`} disabled={disabled} onClick={() => align(value)} title={`Align ${label.toLowerCase()} ${target === 'selection' ? 'to selection bounds' : 'as a group to work area'}`} className="!px-1 !text-[10.5px]">
            <Icon className="h-3.5 w-3.5 shrink-0" /> {label}
          </Btn>
        ))}
      </div>
      <Btn testId="button-align-work-area-center" tone="teal" className="w-full" disabled={!ed.roots.length} onClick={() => ed.actions.align('center', 'work-area')}>
        <Crosshair className="h-3.5 w-3.5" /> Centre in work area
      </Btn>
      <Hint label="Alignment help">
        Each other aligns individual objects to the combined selection bounds. Work area moves the selection as one collective group, preserving all spacing. Centre in work area centres on both axes without creating a permanent group. Bounds include visible live copies. Fixed repeat pivots move with aligned objects so patterns do not distort. For a source inside a repeated group, select the parent group instead. Each alignment is one undoable edit.
      </Hint>
    </Section>
  );
}
