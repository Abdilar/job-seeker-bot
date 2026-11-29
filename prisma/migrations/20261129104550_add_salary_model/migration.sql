/*
  Warnings:

  - You are about to drop the column `salary` on the `JobDetail` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "JobDetail" DROP COLUMN "salary",
ADD COLUMN     "descriptionCompany" TEXT;

-- CreateTable
CREATE TABLE "Salary" (
    "id" TEXT NOT NULL,
    "raw" TEXT,
    "min" INTEGER,
    "max" INTEGER,
    "detailId" TEXT NOT NULL,

    CONSTRAINT "Salary_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Salary_detailId_key" ON "Salary"("detailId");

-- AddForeignKey
ALTER TABLE "Salary" ADD CONSTRAINT "Salary_detailId_fkey" FOREIGN KEY ("detailId") REFERENCES "JobDetail"("id") ON DELETE CASCADE ON UPDATE CASCADE;
