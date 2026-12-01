'use client';

import type { B2InfoListExercise } from '../types';

/**
 * Silent, non-interactive text block: optional bold heading, paragraphs and/or a bulleted list.
 * Unlike the shared `reading_text` it has no „Слушай“ button, no per-paragraph speaker icons and
 * no TTS — for purely informative content (e.g. an intro paragraph or a list of kinds of information).
 */
export function InfoList({ exercise }: { exercise: B2InfoListExercise }) {
  return (
    <div className="bg-white rounded-xl p-6 md:p-8 shadow-md">
      {exercise.heading && (
        <p className="mb-3 text-lg md:text-xl font-bold text-gray-900">{exercise.heading}</p>
      )}
      {exercise.paragraphs?.map((paragraph, i) => (
        <p key={i} className="mb-3 last:mb-0 text-base md:text-lg leading-relaxed text-gray-800">
          {paragraph}
        </p>
      ))}
      {exercise.items && exercise.items.length > 0 && (
        <ul
          className="list-disc list-outside pl-6 space-y-1.5 text-base md:text-lg text-gray-800"
          style={{ listStyleType: 'disc' }}
        >
          {exercise.items.map((item, i) => (
            <li key={i} style={{ display: 'list-item' }}>
              {item}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
