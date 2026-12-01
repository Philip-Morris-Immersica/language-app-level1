'use client';

import { WorkbookFillBlank as SharedWorkbookFillBlank } from '@/components/exercises/WorkbookFillBlank';
import type { WorkbookFillBlankExercise } from '@/content/types';
import type { B2WorkbookFillBlankExtras } from '../types';
import { ModelBox } from './ModelBox';

interface Props {
  exercise: WorkbookFillBlankExercise;
  onComplete?: (correct: boolean, score: number) => void;
  exerciseId?: string;
}

/** Model rows → box lines: each blank gets its answer as `**…**`, `|` splits a row into lines. */
function modelLines(rows: WorkbookFillBlankExercise['sentences']): string[] {
  return rows.flatMap(row => {
    let i = 0;
    const filled = row.text.replace(/_{3,}/g, () => `**${row.correctAnswers[i++] ?? ''}**`);
    return filled.split('|').map(part => part.trim()).filter(Boolean);
  });
}

/** Nested shared card loses its own frame; qa-stacked numbers turn grey. */
const FLAT_CSS = `
.b2-wfb-flat > div { padding: 0 !important; box-shadow: none !important; border-radius: 0 !important; }
.b2-wfb-plain-num span.text-\\[\\#0072BC\\] { color: #737373; }
`;

/**
 * B2 workbook_fill_blank — the shared renderer plus `modelBox` / `plainNumbers`
 * (see `B2WorkbookFillBlankExtras`). Dropdown behaviour stays the shared one.
 */
export function B2WorkbookFillBlank({ exercise, onComplete, exerciseId }: Props) {
  const id = exerciseId ?? exercise.id;
  const { modelBox, plainNumbers } = exercise as WorkbookFillBlankExercise & B2WorkbookFillBlankExtras;
  const {
    sentences: allSentences,
    layout,
    columnSplitAt,
    hideSentenceNumbers,
    columnLabels,
    imageUrl,
    noZoom,
    images,
    headerImages,
    listeningText,
  } = exercise;

  const model = modelBox ? modelLines(allSentences.filter(s => s.isExample)) : [];
  const sentences = modelBox ? allSentences.filter(s => !s.isExample) : allSentences;

  const shared = (
    <SharedWorkbookFillBlank
      sentences={sentences}
      layout={layout}
      columnSplitAt={columnSplitAt}
      hideSentenceNumbers={hideSentenceNumbers}
      columnLabels={columnLabels}
      imageUrl={imageUrl}
      noZoom={noZoom}
      images={images}
      headerImages={headerImages}
      listeningText={listeningText}
      onComplete={onComplete}
      exerciseId={id}
    />
  );

  if (model.length === 0 && !plainNumbers) return shared;

  return (
    <>
      <style>{FLAT_CSS}</style>
      {model.length > 0 ? (
        <div className="bg-white rounded-xl p-6 md:p-8 shadow-md">
          <ModelBox lines={model} />
          <div className={`b2-wfb-flat${plainNumbers ? ' b2-wfb-plain-num' : ''}`}>{shared}</div>
        </div>
      ) : (
        <div className="b2-wfb-plain-num">{shared}</div>
      )}
    </>
  );
}
