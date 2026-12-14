-- CreateEnum
CREATE TYPE "OvertimeMode" AS ENUM ('BANK', 'PAY');

-- CreateEnum
CREATE TYPE "PeriodStatus" AS ENUM ('CLOSED', 'REOPENED');

-- AlterTable
ALTER TABLE "organization" ADD COLUMN     "hourBankValidityMonths" INTEGER NOT NULL DEFAULT 6,
ADD COLUMN     "overtimeMode" "OvertimeMode" NOT NULL DEFAULT 'BANK',
ADD COLUMN     "overtimeRestDayPercent" INTEGER NOT NULL DEFAULT 100,
ADD COLUMN     "overtimeWeekdayPercent" INTEGER NOT NULL DEFAULT 50;

-- CreateTable
CREATE TABLE "pay_periods" (
    "id" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "status" "PeriodStatus" NOT NULL,
    "closedAt" TIMESTAMP(3) NOT NULL,
    "closedById" TEXT NOT NULL,
    "reopenedAt" TIMESTAMP(3),

    CONSTRAINT "pay_periods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "monthly_summaries" (
    "id" TEXT NOT NULL,
    "periodId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "monthly_summaries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hour_bank_entries" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "periodId" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "minutes" INTEGER NOT NULL,
    "expiresOn" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hour_bank_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "pay_periods_month_key" ON "pay_periods"("month");

-- CreateIndex
CREATE UNIQUE INDEX "monthly_summaries_periodId_userId_key" ON "monthly_summaries"("periodId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "hour_bank_entries_userId_month_key" ON "hour_bank_entries"("userId", "month");

-- AddForeignKey
ALTER TABLE "pay_periods" ADD CONSTRAINT "pay_periods_closedById_fkey" FOREIGN KEY ("closedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "monthly_summaries" ADD CONSTRAINT "monthly_summaries_periodId_fkey" FOREIGN KEY ("periodId") REFERENCES "pay_periods"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "monthly_summaries" ADD CONSTRAINT "monthly_summaries_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hour_bank_entries" ADD CONSTRAINT "hour_bank_entries_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hour_bank_entries" ADD CONSTRAINT "hour_bank_entries_periodId_fkey" FOREIGN KEY ("periodId") REFERENCES "pay_periods"("id") ON DELETE CASCADE ON UPDATE CASCADE;
