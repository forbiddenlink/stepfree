/** Holds the space of an answer while it loads. */
export function Loading({ children }: { children: string }): React.JSX.Element {
  return (
    <div role="status" className="space-y-4 py-2">
      <p className="text-xl font-bold">{children}</p>
      <div aria-hidden="true" className="space-y-3 motion-safe:animate-pulse">
        {["w-2/3", "w-full", "w-5/6", "w-full", "w-1/2"].map((w, i) => (
          <div key={i} className={`h-6 bg-line/25 ${w}`} />
        ))}
      </div>
    </div>
  );
}
