import React, { Fragment } from "react";

/** Plain text with clickable HTTP sources, without accepting HTML or markdown. */
export function LinkedText({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s<>"']+)/g);
  return <span style={{ whiteSpace: "pre-line", overflowWrap: "anywhere" }}>{parts.map((part, index) => {
    if (!/^https?:\/\//.test(part)) return <Fragment key={index}>{part}</Fragment>;
    const link = part.replace(/[.,;!?]+$/, "");
    try { new URL(link); } catch { return <Fragment key={index}>{part}</Fragment>; }
    return <Fragment key={index}><a href={link} target="_blank" rel="noreferrer">{link}</a>{part.slice(link.length)}</Fragment>;
  })}</span>;
}
