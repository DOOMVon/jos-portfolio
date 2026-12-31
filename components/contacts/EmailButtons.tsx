"use client";

import { useEffect, useRef, useState } from "react";
import { Foil } from "@/components/common/Foil";
import { EMAIL } from "@/lib/contacts/content";

const HREF = `mailto:${EMAIL.address}?subject=${encodeURIComponent(
  EMAIL.subject
)}&body=${encodeURIComponent(EMAIL.body)}`;

export function EmailButtons() {
  const [copied, setCopied] = useState(false);
  const [refused, setRefused] = useState(false);
  const timer = useRef(0);
  const address = useRef<HTMLSpanElement>(null);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const copy = () => {
    // Says so at once, and takes it back in the rare case that the browser refuses.
    setCopied(true);
    setRefused(false);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 2200);
    const written = navigator.clipboard?.writeText(EMAIL.address) ?? Promise.reject();
    written.catch(() => {
      setCopied(false);
      setRefused(true);
      const range = document.createRange();
      if (address.current) range.selectNodeContents(address.current);
      window.getSelection()?.removeAllRanges();
      window.getSelection()?.addRange(range);
    });
  };

  return (
    <div className="mail">
      <div className="mail__row">
        <a className="button button--full" href={HREF}>
          <Foil />
          EMAIL ME
          <span aria-hidden="true">&#8599;</span>
        </a>
        <button type="button" className="button" onClick={copy}>
          <span className="button__swap" data-on={!copied}>
            COPY ADDRESS
          </span>
          <span className="button__swap" data-on={copied} aria-hidden="true">
            COPIED
          </span>
        </button>
      </div>
      <p className="mail__address">
        <span ref={address}>{EMAIL.address}</span>
      </p>
      <p className="visually-hidden" role="status">
        {copied
          ? "Address copied"
          : refused
            ? "Address selected, copy it from the page"
            : ""}
      </p>
    </div>
  );
}
