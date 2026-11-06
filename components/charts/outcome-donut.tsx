"use client";

import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";

export function OutcomeDonut({
  succeeded,
  dead,
  pending,
  successRate,
}: {
  succeeded: number;
  dead: number;
  pending: number;
  successRate: number;
}) {
  const data = [
    { name: "Succeeded", value: succeeded, color: "var(--chart-1)" },
    { name: "Dead", value: dead, color: "var(--destructive)" },
    { name: "Pending", value: pending, color: "var(--chart-3)" },
  ];
  const total = succeeded + dead + pending;

  return (
    <div className="relative h-[190px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Tooltip
            contentStyle={{
              background: "var(--popover)",
              border: "1px solid var(--border)",
              borderRadius: 8,
              fontSize: 11,
            }}
            itemStyle={{ color: "var(--foreground)" }}
          />
          <Pie
            data={total === 0 ? [{ name: "No data", value: 1, color: "var(--muted)" }] : data}
            dataKey="value"
            nameKey="name"
            innerRadius={58}
            outerRadius={78}
            paddingAngle={total === 0 ? 0 : 3}
            strokeWidth={0}
          >
            {(total === 0 ? [{ color: "var(--muted)" }] : data).map((entry, index) => (
              <Cell key={index} fill={entry.color} />
            ))}
          </Pie>
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-mono text-2xl text-foreground">
          {successRate.toFixed(1)}%
        </span>
        <span className="mt-0.5 text-[9px] uppercase tracking-[0.16em] text-muted-foreground">
          success
        </span>
      </div>
    </div>
  );
}
