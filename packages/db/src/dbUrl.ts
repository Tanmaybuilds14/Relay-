export interface PgSsl {
  rejectUnauthorized: false;
}

export function sslFromConnectionString(
  connectionString: string,
): PgSsl | undefined {
  let url: URL;
  try {
    url = new URL(connectionString);
  } catch {
    return undefined;
  }

  const sslmode = url.searchParams.get("sslmode");
  if (!sslmode || sslmode === "disable") {
    return undefined;
  }

  return { rejectUnauthorized: false };
}
