'use client';

/**
 * B2 sort-into-boxes: drag each word from the pool into one of several titled boxes
 * (2×2 grid on desktop). Click a placed word to send it back to the pool.
 * Score = one point per correctly placed word (`alternateBoxIds` are also accepted).
 * No audio, so no TTS collector is needed.
 */

import { useEffect, useRef, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  closestCenter,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useT } from '@/i18n/useT';
import { useExercisePersistence } from '@/hooks/useExercisePersistence';
import type { B2SortIntoBoxesExercise } from '../types';

interface Props {
  exercise: B2SortIntoBoxesExercise;
  onComplete?: (correct: boolean, score: number) => void;
  exerciseId?: string;
}

interface SavedState {
  placements?: Record<string, string | null>;
  validation?: Record<string, boolean>;
  isSubmitted?: boolean;
}

function Chip({
  id,
  text,
  status,
  onClick,
}: {
  id: string;
  text: string;
  status?: boolean;
  onClick?: () => void;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id, data: { text } });
  const tone =
    status === true
      ? 'border-green-500 bg-green-50 text-green-700'
      : status === false
        ? 'border-[#D25A45] bg-[#FCE2DE]/40 text-[#683229]'
        : 'border-[#6B7B3F] bg-white hover:border-[#32C189] hover:bg-[#DAF6EB]';
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      onClick={onClick}
      style={{ opacity: isDragging ? 0 : 1 }}
      className={`px-3 py-2 rounded-lg border-2 font-medium text-base min-h-[44px] shadow-sm flex items-center cursor-grab active:cursor-grabbing select-none touch-none transition-colors ${tone}`}
    >
      <span className="break-words">{text}</span>
    </div>
  );
}

function Box({
  id,
  title,
  isOver,
  children,
}: {
  id: string;
  title: string;
  isOver: boolean;
  children: React.ReactNode;
}) {
  const { setNodeRef } = useDroppable({ id });
  return (
    <div
      className={`rounded-xl border-2 overflow-hidden transition-colors ${
        isOver ? 'border-[#32C189]' : 'border-[#7ab356]'
      }`}
    >
      <div className="bg-[#5a8a3c] text-white font-bold text-center py-2 px-3 text-base md:text-lg">{title}</div>
      <div
        ref={setNodeRef}
        className={`flex flex-wrap content-start gap-2 p-3 min-h-[140px] ${isOver ? 'bg-[#DAF6EB]/50' : 'bg-[#f4faee]'}`}
      >
        {children}
      </div>
    </div>
  );
}

export function SortIntoBoxes({ exercise, onComplete }: Props) {
  const t = useT();
  const { savedState, saveState } = useExercisePersistence(exercise.id);
  const s = savedState as SavedState | undefined;
  const [placements, setPlacements] = useState<Record<string, string | null>>(() => s?.placements ?? {});
  const [validation, setValidation] = useState<Record<string, boolean>>(() => s?.validation ?? {});
  const [isSubmitted, setIsSubmitted] = useState<boolean>(() => s?.isSubmitted ?? false);
  const [overId, setOverId] = useState<string | null>(null);
  const [activeText, setActiveText] = useState<string | null>(null);
  const mounted = useRef(false);

  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    saveState({ placements, validation, isSubmitted });
  }, [placements, validation, isSubmitted]);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 8 } }),
  );

  const unlock = () => {
    if (isSubmitted) {
      setIsSubmitted(false);
      setValidation({});
    }
  };

  const handleDragStart = (e: DragStartEvent) => {
    setActiveText((e.active.data.current as { text?: string } | undefined)?.text ?? null);
  };

  const handleDragEnd = (e: DragEndEvent) => {
    setActiveText(null);
    setOverId(null);
    if (!e.over) return;
    const itemId = String(e.active.id);
    const target = String(e.over.id);
    unlock();
    // Dropped on the pool → back to the pool; on a box → placed there.
    setPlacements(prev => ({ ...prev, [itemId]: target === 'pool' ? null : target }));
  };

  const handleReset = () => {
    setPlacements({});
    setValidation({});
    setIsSubmitted(false);
    saveState({ placements: {}, validation: {}, isSubmitted: false });
  };

  const handleSubmit = () => {
    const v: Record<string, boolean> = {};
    let correct = 0;
    for (const item of exercise.items) {
      const placed = placements[item.id];
      const ok = !!placed && (placed === item.boxId || !!item.alternateBoxIds?.includes(placed));
      v[item.id] = ok;
      if (ok) correct++;
    }
    setValidation(v);
    setIsSubmitted(true);
    const total = exercise.items.length;
    onComplete?.(correct === total, exercise.points ? (correct / total) * exercise.points : correct);
  };

  const pool = exercise.items.filter(i => !placements[i.id]);
  const correctCount = Object.values(validation).filter(Boolean).length;
  const { setNodeRef: setPoolRef } = useDroppable({ id: 'pool' });

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={handleDragStart}
      onDragOver={e => setOverId(e.over ? String(e.over.id) : null)}
      onDragEnd={handleDragEnd}
      onDragCancel={() => {
        setActiveText(null);
        setOverId(null);
      }}
    >
      <div className="bg-white rounded-xl p-6 md:p-8 shadow-md">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {exercise.boxes.map(box => (
            <Box key={box.id} id={box.id} title={box.title} isOver={overId === box.id}>
              {exercise.items
                .filter(i => placements[i.id] === box.id)
                .map(i => (
                  <Chip
                    key={i.id}
                    id={i.id}
                    text={i.text}
                    status={isSubmitted ? validation[i.id] : undefined}
                    onClick={() => {
                      if (isSubmitted) return;
                      setPlacements(prev => ({ ...prev, [i.id]: null }));
                    }}
                  />
                ))}
            </Box>
          ))}
        </div>

        <div
          ref={setPoolRef}
          className={`mt-6 pt-6 border-t-2 border-gray-100 flex flex-wrap gap-2 min-h-[56px] ${overId === 'pool' ? 'bg-[#DAF6EB]/30' : ''}`}
        >
          {pool.map(i => (
            <Chip key={i.id} id={i.id} text={i.text} />
          ))}
        </div>

        <div className="flex gap-3 mt-6">
          <Button
            onClick={handleSubmit}
            className="bg-[#32C189] hover:bg-[#257958] text-white text-base font-semibold px-8 py-3 min-h-[48px] active:scale-95 transition-transform rounded-lg"
          >
            {t('exercise.checkAnswers')}
          </Button>
          <Button
            variant="outline"
            onClick={handleReset}
            className="text-base font-semibold px-6 py-3 min-h-[48px] active:scale-95 transition-transform rounded-lg border-2"
          >
            <RotateCcw className="w-4 h-4 mr-2" />
            {t('exercise.reset')}
          </Button>
        </div>

        {isSubmitted && (
          <div className="mt-6 p-4 rounded-lg bg-white border-2 border-[#8B9D5F]">
            <p className="text-base font-semibold text-gray-800">
              {t('exercise.result')} {correctCount} / {exercise.items.length} {t('exercise.correct_n')}
            </p>
          </div>
        )}
      </div>

      <DragOverlay dropAnimation={null}>
        {activeText ? (
          <div className="px-3 py-2 rounded-lg border-2 border-[#32C189] bg-[#DAF6EB] text-base font-medium shadow-2xl scale-105 max-w-md">
            <span className="break-words">{activeText}</span>
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
