import QRCode from "qrcode";

import { authErrorResponse, requireAuth, requireVenueAccess } from "@/lib/auth/guards";
import { getAppUrl } from "@/lib/app-url";
import { prisma } from "@/lib/prisma";

type RouteContext = {
  params: Promise<{ venueId: string }>;
};

function errorResponse(message: string, status: number): Response {
  return Response.json(
    { error: message },
    { status, headers: { "Cache-Control": "private, no-store" } },
  );
}

export async function GET(request: Request, context: RouteContext): Promise<Response> {
  try {
    const user = await requireAuth();
    const { venueId } = await context.params;
    await requireVenueAccess(venueId, { user });

    const venue = await prisma.venue.findFirst({
      where: {
        id: venueId,
        deletedAt: null,
        organization: { deletedAt: null },
      },
      select: { slug: true },
    });
    if (!venue) return errorResponse("Заведение не найдено.", 404);

    const targetUrl = `${getAppUrl()}/r/${encodeURIComponent(venue.slug)}`;
    const searchParams = new URL(request.url).searchParams;
    const format = searchParams.get("format") ?? "png";
    if (format !== "png" && format !== "svg") {
      return errorResponse("Формат должен быть png или svg.", 400);
    }
    const download = searchParams.get("download") === "1";
    const safeSlug = venue.slug.replace(/[^a-z0-9-]/gi, "-");
    const headers = new Headers({
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="menu-${safeSlug}.${format}"`,
    });

    if (format === "svg") {
      const svg = await QRCode.toString(targetUrl, {
        type: "svg",
        errorCorrectionLevel: "H",
        margin: 4,
      });
      headers.set("Content-Type", "image/svg+xml; charset=utf-8");
      return new Response(svg, { headers });
    }

    const png = await QRCode.toBuffer(targetUrl, {
      type: "png",
      width: 1600,
      errorCorrectionLevel: "H",
      margin: 4,
    });
    const body = png.buffer.slice(png.byteOffset, png.byteOffset + png.byteLength) as ArrayBuffer;
    headers.set("Content-Type", "image/png");
    return new Response(body, { headers });
  } catch (error) {
    return authErrorResponse(error) ?? errorResponse("Не удалось сформировать QR-код.", 500);
  }
}
