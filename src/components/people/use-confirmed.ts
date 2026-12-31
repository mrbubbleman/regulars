import { useCallback } from "react";
import { useRepo, type Change } from "@/lib/repo";

/** For changes that leave nothing on screen to show for themselves. Says so once they are saved. */
export function useConfirmed(): (change: Change, done: string) => void {
  const { act, setNotice } = useRepo();
  return useCallback(
    (change, done) => {
      void act(change).then((saved) => {
        if (saved) setNotice({ kind: "done", text: done });
      });
    },
    [act, setNotice],
  );
}
