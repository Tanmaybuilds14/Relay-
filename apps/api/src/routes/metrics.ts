import { Router } from "express";
import { z } from "zod";
import { query } from "@relay/db";
import { badRequest, formatIssues } from "../httpErrors.js";
import { getProducer } from "../middleware/apiKey.js";

const rangeSchema = z.object({
  days: z.coerce.number().int().min(1).max(90).default(7),
});

interface EventDayRow {
  day: string;
  events: number;
}

interface DeliveryDayRow {
  day: string;
  total: number;
  succeeded: number;
  dead: number;
  pending: number;
}

interface LatencyRow {
  attempts: number;
  p50: string | null;
  p95: string | null;
  average: string | null;
}

interface FailingEndpointRow {
  id: string;
  url: string;
  dead: number;
  total: number;
}

function dayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function percent(part: number, total: number): number {
  return total === 0 ? 0 : Math.round((part / total) * 1000) / 10;
}

function round(value: string | null): number {
  return value === null ? 0 : Math.round(Number(value));
}

export const metricsRouter: Router = Router();

/**
 * GET /v1/metrics?days=7
 *
 * Producer-scoped rollups for the dashboard: daily event/delivery series, delivery
 * outcome totals, attempt latency percentiles and the endpoints with the most dead
 * letters inside the window. Everything is derived from the delivery ledger, so it
 * reflects exactly what the retry engine did.
 */
metricsRouter.get("/metrics", async (req, res) => {
  const producer = getProducer(req);

  const parsed = rangeSchema.safeParse(req.query);
  if (!parsed.success) {
    throw badRequest("invalid range", formatIssues(parsed.error));
  }
  const { days } = parsed.data;

  const [eventDays, deliveryDays, latency, failing, endpointCounts] =
    await Promise.all([
      query<EventDayRow>(
        `SELECT to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day,
                count(*)::int AS events
           FROM events
          WHERE producer_id = $1
            AND created_at >= now() - ($2 || ' days')::interval
          GROUP BY 1
          ORDER BY 1`,
        [producer.id, days],
      ),
      query<DeliveryDayRow>(
        `SELECT to_char(d.updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day,
                count(*)::int AS total,
                count(*) FILTER (WHERE d.status = 'succeeded')::int AS succeeded,
                count(*) FILTER (WHERE d.status = 'dead')::int AS dead,
                count(*) FILTER (WHERE d.status = 'pending')::int AS pending
           FROM deliveries d
           JOIN events ev ON ev.id = d.event_id
          WHERE ev.producer_id = $1
            AND d.updated_at >= now() - ($2 || ' days')::interval
          GROUP BY 1
          ORDER BY 1`,
        [producer.id, days],
      ),
      query<LatencyRow>(
        `SELECT count(*)::int AS attempts,
                percentile_cont(0.5) WITHIN GROUP (ORDER BY a.latency_ms) AS p50,
                percentile_cont(0.95) WITHIN GROUP (ORDER BY a.latency_ms) AS p95,
                avg(a.latency_ms) AS average
           FROM delivery_attempts a
           JOIN deliveries d ON d.id = a.delivery_id
           JOIN events ev ON ev.id = d.event_id
          WHERE ev.producer_id = $1
            AND a.created_at >= now() - ($2 || ' days')::interval`,
        [producer.id, days],
      ),
      query<FailingEndpointRow>(
        `SELECT ep.id, ep.url,
                count(*) FILTER (WHERE d.status = 'dead')::int AS dead,
                count(*)::int AS total
           FROM deliveries d
           JOIN events ev ON ev.id = d.event_id
           JOIN endpoints ep ON ep.id = d.endpoint_id
          WHERE ev.producer_id = $1
            AND d.updated_at >= now() - ($2 || ' days')::interval
          GROUP BY ep.id, ep.url
         HAVING count(*) FILTER (WHERE d.status = 'dead') > 0
          ORDER BY dead DESC, total DESC
          LIMIT 5`,
        [producer.id, days],
      ),
      query<{ endpoints: number; active: number }>(
        `SELECT count(*)::int AS endpoints,
                count(*) FILTER (WHERE active)::int AS active
           FROM endpoints
          WHERE producer_id = $1`,
        [producer.id],
      ),
    ]);

  // The query already renders the UTC day, so the key and the fill loop below agree
  // no matter which time zone the database session uses.
  const eventsByDay = new Map(
    eventDays.rows.map((row) => [row.day, row.events]),
  );
  const deliveriesByDay = new Map(
    deliveryDays.rows.map((row) => [row.day, row]),
  );

  // Fill empty days so the chart keeps a continuous time axis.
  const series: {
    date: string;
    events: number;
    deliveries: number;
    succeeded: number;
    dead: number;
    pending: number;
  }[] = [];
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = new Date(today);
    date.setUTCDate(date.getUTCDate() - offset);
    const key = dayKey(date);
    const delivery = deliveriesByDay.get(key);
    series.push({
      date: key,
      events: eventsByDay.get(key) ?? 0,
      deliveries: delivery?.total ?? 0,
      succeeded: delivery?.succeeded ?? 0,
      dead: delivery?.dead ?? 0,
      pending: delivery?.pending ?? 0,
    });
  }

  const totals = series.reduce(
    (accumulator, day) => {
      accumulator.events += day.events;
      accumulator.deliveries += day.deliveries;
      accumulator.succeeded += day.succeeded;
      accumulator.dead += day.dead;
      accumulator.pending += day.pending;
      return accumulator;
    },
    { events: 0, deliveries: 0, succeeded: 0, dead: 0, pending: 0 },
  );

  const attempts = latency.rows[0];
  const endpointSummary = endpointCounts.rows[0];

  res.json({
    range: {
      days,
      from: series[0]?.date ?? dayKey(today),
      to: dayKey(today),
    },
    totals: {
      ...totals,
      // Success rate excludes deliveries still in flight.
      successRate: percent(totals.succeeded, totals.succeeded + totals.dead),
      attempts: attempts?.attempts ?? 0,
      p50LatencyMs: round(attempts?.p50 ?? null),
      p95LatencyMs: round(attempts?.p95 ?? null),
      avgLatencyMs: round(attempts?.average ?? null),
      endpoints: endpointSummary?.endpoints ?? 0,
      activeEndpoints: endpointSummary?.active ?? 0,
    },
    series,
    topFailingEndpoints: failing.rows.map((row) => ({
      id: row.id,
      url: row.url,
      dead: row.dead,
      total: row.total,
      failureRate: percent(row.dead, row.total),
    })),
  });
});
