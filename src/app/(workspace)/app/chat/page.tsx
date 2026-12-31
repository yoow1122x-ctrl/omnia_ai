import { Suspense } from "react";
import { ChatInterface } from "@/components/chat-interface";

export default function ChatPage() {
	return <Suspense fallback={<div className="mx-auto max-w-3xl py-10 text-sm text-white/40">Loading your workspace...</div>}><ChatInterface /></Suspense>;
}