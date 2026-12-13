"use client";

import { createContext, useContext } from "react";
import type { Viewer } from "./member";

const Ctx = createContext<Viewer | null>(null);

export function ViewerProvider({ viewer, children }: { viewer: Viewer | null; children: React.ReactNode }) {
  return <Ctx.Provider value={viewer}>{children}</Ctx.Provider>;
}

export function useViewer() {
  return useContext(Ctx);
}
