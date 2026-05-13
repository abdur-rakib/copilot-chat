import { streamText } from "ai";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { createModelsClient } from "@/lib/github-models";

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);

  if (!session?.accessToken) {
    return new Response("Unauthorized", { status: 401 });
  }

  try {
    const { model, messages } = await req.json();

    if (!model || !messages?.length) {
      return new Response("Bad Request: model and messages required", { status: 400 });
    }

    const githubModels = createModelsClient(session.accessToken);

    const result = streamText({
      model: githubModels(model),
      messages,
    });

    return result.toTextStreamResponse();
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Internal server error";
    const status =
      message.includes("401") ? 401 :
      message.includes("403") ? 403 :
      message.includes("429") ? 429 : 500;

    return new Response(JSON.stringify({ error: message }), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  }
}
