"use client";

import { useId, useState } from "react";
import { Icon } from "@nexora/chrome";

export interface FaqEntry {
  question: string;
  answer: string;
}

/** One question: a disclosure button (aria-expanded/aria-controls) inside a heading. */
function FaqItem({ entry }: { entry: FaqEntry }) {
  const [isOpen, setOpen] = useState(false);
  const answerId = useId();
  return (
    <div className="faq__item">
      <h3 className="faq__q">
        <button
          type="button"
          className="faq__btn"
          aria-expanded={isOpen}
          aria-controls={answerId}
          onClick={() => setOpen((value) => !value)}
        >
          <span>{entry.question}</span>
          <Icon name="plus" />
        </button>
      </h3>
      <div className="faq__a" id={answerId} hidden={!isOpen}>
        <p>{entry.answer}</p>
      </div>
    </div>
  );
}

/** The product page FAQ accordion (design spec §10, row 11). */
export function Faq({ entries }: { entries: FaqEntry[] }) {
  return (
    <div className="faq">
      {entries.map((entry) => (
        <FaqItem key={entry.question} entry={entry} />
      ))}
    </div>
  );
}
