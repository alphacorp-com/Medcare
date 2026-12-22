import { NextResponse } from "next/server";
import { logisticsGuard } from "@/lib/logistics/guard";
import type { Result } from "@/lib/logistics/purchasing-input";
import { badInput, jsonBody } from "@/lib/logistics/purchasing-http";
import { servicesFailure } from "@/lib/logistics/services-http";
import { uuid } from "@/lib/stock/input";
import type { ModuleAction } from "@/types/next-auth";

type Context = { params: Promise<{ id: string }> };
type Guarded = { tenantId: string; userId: string };

interface ActionRoute<T> {
  // Right the action needs (the guard checks it, and the licence, before anything else).
  right: ModuleAction;
  // Error code answered (404) when the id is not a uuid or not a document of the facility.
  notFound: string;
  label: string;
  // Parses the JSON body; actions without a body leave it out.
  parse?: (body: Record<string, unknown>) => Result<T>;
  run: (actor: Guarded, id: string, input: T) => Promise<unknown>;
}

// POST /…/:id/<action>: the same sequence for every action on a document of the services modules
// (guard, id, body, action, refusals as 4xx), so each route file only states what is specific.
export function actionRoute<T = undefined>(options: ActionRoute<T>) {
  return async function POST(request: Request, { params }: Context) {
    try {
      const guard = await logisticsGuard(options.right);
      if (!guard.ok) return guard.response;
      const id = uuid((await params).id);
      if (!id) return NextResponse.json({ error: options.notFound, success: false }, { status: 404 });
      let input = undefined as T;
      if (options.parse) {
        const body = await jsonBody(request);
        if (!body) return badInput("invalid_body");
        const parsed = options.parse(body);
        if (!parsed.ok) return badInput(parsed.error, parsed.line);
        input = parsed.value;
      }
      const data = await options.run(guard, id, input);
      return NextResponse.json(data === undefined ? { success: true } : { data, success: true });
    } catch (error) {
      const refusal = servicesFailure(error);
      if (refusal) return refusal;
      console.error(`[POST ${options.label}]`, error);
      return NextResponse.json({ error: "Request failed", success: false }, { status: 500 });
    }
  };
}
