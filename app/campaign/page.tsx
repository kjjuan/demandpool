import Link from "next/link";
import { connection } from "next/server";
import SiteHeader from "@/app/components/SiteHeader";
import { HostedCard } from "@/app/components/CampaignCards";
import { publishedHosted } from "@/lib/hosted";
import styles from "./campaign.module.css";

type Filter = "all" | "open" | "forming" | "platform" | "members";
const filters: { label: string; value: Filter }[] = [
  { label: "All groups", value: "all" }, { label: "Ready to join", value: "open" },
  { label: "Forming", value: "forming" }, { label: "Platform", value: "platform" }, { label: "Members", value: "members" },
];

export default async function CampaignPage({ searchParams }: { searchParams: Promise<{ q?: string; filter?: string }> }) {
  await connection();
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 120) : "";
  const filter: Filter = filters.some(item => item.value === params.filter) ? params.filter as Filter : "all";
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  const all = await publishedHosted();
  const hosted = all.filter(item => terms.every(word => `${item.title} ${item.variant} ${item.name}`.toLowerCase().includes(word)))
    .filter(item => filter === "all" || filter === "open" && item.phase === "ACTIVE" ||
      filter === "forming" && ["GATHERING_INTEREST", "SOURCING"].includes(item.phase ?? "") ||
      filter === "platform" && item.creator_kind === "PLATFORM" || filter === "members" && item.creator_kind === "MEMBER");
  const preserve = (value: Filter) => `/campaign?filter=${value}${q ? `&q=${encodeURIComponent(q)}` : ""}`;
  return <div className={styles.page}><SiteHeader /><main className={styles.main}>
    <div className={styles.heading}><div><span className={styles.eyebrow}>DISCOVER · SINGAPORE</span><h1>Find your next group buy.</h1><p>Explore campaigns from members and The Collective, each with a visible stage and next step.</p></div><Link href="/start" className={styles.primary}>Start a group <span aria-hidden="true">↗</span></Link></div>
    <form action="/campaign" method="get" className={styles.search} role="search"><input name="q" type="search" aria-label="Search campaigns" defaultValue={q} maxLength={120} placeholder="Search campaigns or hosts" /><button type="submit">Search</button></form>
    <nav className={styles.filters} aria-label="Campaign filters">{filters.map(item => <Link key={item.value} href={preserve(item.value)} aria-current={filter === item.value ? "page" : undefined}>{item.label}</Link>)}</nav>
    <div className={styles.resultHead}><h2>{q ? `Results for “${q}”` : filters.find(item => item.value === filter)?.label}</h2><span>{hosted.length} {hosted.length === 1 ? "group" : "groups"}</span></div>
    {hosted.length ? <div className={styles.grid}>{hosted.map(item => <HostedCard key={item.id} campaign={item} />)}</div> : <div className={styles.empty}><h2>No groups found</h2><p>Try another search, or share a product link and start a group yourself.</p><Link href={q ? `/start?name=${encodeURIComponent(q)}` : "/start"}>Start a group buy</Link></div>}
    <p className={styles.footnote}>Demo campaigns are labelled. A supplier offer and real payment commitment are separate steps.</p>
  </main></div>;
}
