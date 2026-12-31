"use client";

import { useRef, useState } from "react";
import type { Visit } from "@/lib/contacts/pass";

export function VisitorPass({
  visit,
  photo,
  onSave,
}: {
  visit: Omit<Visit, "photo">;
  photo: { taken: boolean; ref: React.RefObject<HTMLCanvasElement | null> };
  onSave: () => Promise<void>;
}) {
  const [note, setNote] = useState("SAVE THIS PASS");
  const busy = useRef(false);

  const save = async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      await onSave();
      setNote("SAVE IT AGAIN");
    } catch {
      setNote("THAT FAILED, TRY AGAIN");
    }
    busy.current = false;
  };

  return (
    <div className="pass">
      <p className="pass__head">
        <span className="pass__title">VISITOR</span>
        <span>{visit.date}</span>
      </p>
      <div className="pass__photo" data-taken={photo.taken}>
        <canvas ref={photo.ref} width={936} height={520} aria-hidden="true" />
        <p>HOLD ANYWHERE TO TAKE YOUR PHOTO</p>
      </div>
      <dl className="pass__rows">
        {visit.rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <button type="button" className="pass__save" onClick={save}>
        {note}
      </button>
    </div>
  );
}
