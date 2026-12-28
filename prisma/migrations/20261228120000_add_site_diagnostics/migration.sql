-- CreateTable
CREATE TABLE "perf_samples" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "route" TEXT NOT NULL,
    "value" DOUBLE PRECISION NOT NULL,
    "status" INTEGER,
    "release" TEXT NOT NULL,
    "sessionId" TEXT,
    "userId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "perf_samples_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "crash_reports" (
    "id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "stack" TEXT NOT NULL,
    "componentStack" TEXT,
    "route" TEXT NOT NULL,
    "method" TEXT,
    "status" INTEGER,
    "userAgent" TEXT,
    "release" TEXT NOT NULL,
    "sessionId" TEXT,
    "userId" TEXT,
    "context" JSONB NOT NULL DEFAULT '{}',
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "crash_reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "perf_samples_kind_createdAt_idx" ON "perf_samples"("kind", "createdAt");

-- CreateIndex
CREATE INDEX "perf_samples_kind_route_createdAt_idx" ON "perf_samples"("kind", "route", "createdAt");

-- CreateIndex
CREATE INDEX "crash_reports_fingerprint_createdAt_idx" ON "crash_reports"("fingerprint", "createdAt");

-- CreateIndex
CREATE INDEX "crash_reports_createdAt_idx" ON "crash_reports"("createdAt");

-- AddForeignKey
ALTER TABLE "perf_samples" ADD CONSTRAINT "perf_samples_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crash_reports" ADD CONSTRAINT "crash_reports_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
