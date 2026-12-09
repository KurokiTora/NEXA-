import { useEffect, useState } from "react";
import { subscribeToDataChanges } from "../lib/realtime";

/**
 * Returns a counter that increments whenever another client changes data on
 * the backend. Add it to a `useEffect` dependency list to refetch the page
 * without the lecturer pressing reload.
 */
export function useDataRevision(): number {
  const [revision, setRevision] = useState(0);

  useEffect(
    () => subscribeToDataChanges(() => setRevision((value) => value + 1)),
    []
  );

  return revision;
}
