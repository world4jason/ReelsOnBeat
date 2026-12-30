export default function PhotoNumber({ number }: { number: number }) {
  return (
    <span className="pointer-events-none absolute top-1.5 right-1.5 grid size-6 place-items-center rounded-full bg-kit-blue text-[13px] font-semibold text-white tabular-nums ring-[1.5px] ring-white">
      {number}
    </span>
  );
}
