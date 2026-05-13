import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import type { ModelInfo } from "@/types";

export const revalidate = 3600;

export async function GET() {
  const session = await getServerSession(authOptions);

  if (!session?.accessToken) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const response = await fetch("https://models.github.ai/catalog/models", {
      headers: {
        Authorization: `Bearer ${session.accessToken}`,
        Accept: "application/vnd.github+json",
      },
    });

    if (!response.ok) {
      return NextResponse.json(
        { error: `Failed to fetch models: ${response.status}` },
        { status: response.status }
      );
    }

    const data = await response.json();

    const models: ModelInfo[] = (Array.isArray(data) ? data : data.models || [])
      .filter((m: Record<string, unknown>) => {
        const caps = m.capabilities as string[] | undefined;
        return caps?.includes("chat");
      })
      .map((m: Record<string, unknown>) => ({
        id: m.id as string,
        name: m.name as string,
        publisher: m.publisher as string,
        summary: (m.summary as string) || "",
      }))
      .sort((a: ModelInfo, b: ModelInfo) => a.publisher.localeCompare(b.publisher) || a.name.localeCompare(b.name));

    return NextResponse.json({ models });
  } catch {
    return NextResponse.json(
      { error: "Failed to fetch models" },
      { status: 500 }
    );
  }
}
