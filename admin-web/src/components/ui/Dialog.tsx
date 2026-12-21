import { useLayoutEffect, useRef, type ReactNode } from "react";

type Props = {
  titleId: string;
  onDismiss: () => void;
  children: ReactNode;
};

export function Dialog({ titleId, onDismiss, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className="m-auto bg-transparent p-0 rounded-3xl w-full max-w-fit max-h-[92dvh] overflow-y-auto backdrop:bg-black/40 backdrop:backdrop-blur-md"
      onCancel={event => {
        event.preventDefault();
        onDismiss();
      }}
    >
      {children}
    </dialog>
  );
}
