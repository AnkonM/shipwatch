import { createContext, useContext } from "react";

/** Where components get "now" from. Tests provide a fixed one; the app uses the real clock. */
export const ClockContext = createContext<() => Date>(() => new Date());

export const useNow = (): Date => useContext(ClockContext)();
