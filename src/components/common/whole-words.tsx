import { Fragment } from "react";

/**
 * A sentence whose hyphened words ("front-foot") stay on one line: in a large headline a browser breaks
 * at the hyphen. For a reader with large letters on a phone it may: the word is as wide as the screen.
 */
export const WholeWords = ({ text }: { text: string }) =>
  text.split(/(\S+-\S+)/).map((part, i) => (i % 2 ? <span key={i} className="whitespace-nowrap big:whitespace-normal">{part}</span> : <Fragment key={i}>{part}</Fragment>));
