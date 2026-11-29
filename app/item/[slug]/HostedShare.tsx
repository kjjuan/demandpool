"use client";

import { useState } from "react";
import styles from "./item.module.css";

export default function HostedShare() {
  const [message, setMessage] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setMessage("Campaign link copied. Share it with your group.");
    } catch { setMessage("Copy this page address from your browser to share it."); }
  }
  return <div className={styles.share}><button type="button" onClick={copy}>Copy campaign link</button>{message && <p role="status">{message}</p>}</div>;
}
