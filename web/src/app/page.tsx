import { Home } from "./Home";
import { readOutageFinishedAt } from "@/lib/feed-read";

// Re-read the ingest timestamp at most once a minute; the chip ages it in the browser between reads.
export const revalidate = 60;

export default async function Page(): Promise<React.JSX.Element> {
  const { finishedAt, readAt } = await readOutageFinishedAt();
  return <Home finishedAt={finishedAt} renderedAt={readAt} />;
}
