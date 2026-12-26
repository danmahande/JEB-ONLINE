import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { ratePatchDecision } from "@/lib/admin-pricing";
import { db } from "@/lib/db";
import { parseProductVariants } from "@/lib/variants";
import { isSameOriginRequest } from "@/lib/request-origin";

export const dynamic = "force-dynamic";

const ratePatchSchema = z
  .object({
    region: z.string().trim().min(1).max(8),
    rateToUsd: z.number().finite().positive().max(100_000_000).optional(),
    autoRefresh: z.boolean().optional(),
    /** Sent only after the owner ticks "Yes, this rate is correct" on a
     *  change the page has already flagged as large. */
    confirmLargeChange: z.boolean().optional(),
  })
  .strict()
  .refine(
    (value) => value.rateToUsd !== undefined || value.autoRefresh !== undefined,
    { message: "Provide a rate or the automatic-update switch." }
  );

/** GET /api/admin/rates — every region's rate and three example products,
 *  so the confirmation panel can show shilling prices before and after. */
export async function GET() {
  try {
    if (!(await isAdminAuthenticated())) {
      return NextResponse.json(
        { success: false, error: "Sign in to manage exchange rates." },
        { status: 401 }
      );
    }

    const [regions, products] = await Promise.all([
      db.regionConfig.findMany({ orderBy: { region: "asc" } }),
      db.product.findMany({
        where: { isActive: true },
        orderBy: [{ category: "asc" }, { productLabel: "asc" }],
        take: 3,
        select: {
          id: true,
          productLabel: true,
          category: true,
          unit: true,
          weight: true,
          unitSellingPrice: true,
          variants: true,
        },
      }),
    ]);

    return NextResponse.json(
      {
        success: true,
        regions,
        products: products.map((product) => ({
          ...product,
          variants: parseProductVariants(product.variants),
        })),
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) {
    console.error("GET /api/admin/rates error:", error);
    return NextResponse.json(
      { success: false, error: "Exchange rates could not be loaded." },
      { status: 500 }
    );
  }
}

/** PATCH /api/admin/rates { region, rateToUsd?, autoRefresh? } */
export async function PATCH(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json(
      { success: false, error: "Request origin could not be verified." },
      { status: 403 }
    );
  }

  try {
    if (!(await isAdminAuthenticated())) {
      return NextResponse.json(
        { success: false, error: "Sign in to manage exchange rates." },
        { status: 401 }
      );
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json(
        { success: false, error: "Request body must be valid JSON." },
        { status: 400 }
      );
    }

    const parsed = ratePatchSchema.safeParse(body);
    if (!parsed.success) {
      const message =
        parsed.error.issues[0]?.message ?? "Check the rate and try again.";
      return NextResponse.json(
        { success: false, error: message },
        { status: 400 }
      );
    }

    const { region, rateToUsd, autoRefresh, confirmLargeChange } = parsed.data;
    const existing = await db.regionConfig.findUnique({ where: { region } });
    if (!existing) {
      return NextResponse.json(
        { success: false, error: "That region does not exist." },
        { status: 404 }
      );
    }

    if (rateToUsd !== undefined) {
      // A typo in the rate rewrites every shilling price at once, so a change
      // of more than 50 percent is refused unless the owner has explicitly
      // confirmed it. The rule itself lives in ratePatchDecision (tested).
      const decision = ratePatchDecision({
        currentRate: existing.rateToUsd,
        nextRate: rateToUsd,
        confirmLargeChange,
      });
      if (!decision.allowed) {
        return NextResponse.json(
          {
            success: false,
            code: "RATE_CHANGE_TOO_LARGE",
            error:
              "That rate is more than 50 percent different from the current one. Check the number.",
            changePercent: decision.changePercent,
          },
          { status: 409 }
        );
      }
    }

    const updated = await db.regionConfig.update({
      where: { region },
      data: {
        ...(rateToUsd !== undefined
          ? { rateToUsd, fxUpdatedAt: new Date() }
          : {}),
        ...(autoRefresh !== undefined ? { autoRefresh } : {}),
      },
    });

    return NextResponse.json(
      { success: true, region: updated },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) {
    console.error("PATCH /api/admin/rates error:", error);
    return NextResponse.json(
      { success: false, error: "The exchange rate could not be saved." },
      { status: 500 }
    );
  }
}
