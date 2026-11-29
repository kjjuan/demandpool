import StartForm from "./StartForm";

export default async function StartPage({ searchParams }: { searchParams: Promise<{ url?: string | string[]; name?: string | string[] }> }) {
  const { url, name } = await searchParams;
  return <StartForm initialUrl={typeof url === "string" ? url.slice(0, 1800) : ""} initialName={typeof name === "string" ? name.slice(0, 120) : ""} />;
}
