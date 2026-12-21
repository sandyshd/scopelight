-- CreateTable
CREATE TABLE "Standard" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "published" TEXT,
    "dataHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Standard_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Requirement" (
    "id" SERIAL NOT NULL,
    "standardId" INTEGER NOT NULL,
    "number" TEXT NOT NULL,
    "principal" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "summary" TEXT NOT NULL,
    "appliesTo" TEXT NOT NULL,
    "frequency" TEXT,
    "effectiveDate" TIMESTAMP(3),
    "milestone" INTEGER,
    "saqTypes" TEXT[],

    CONSTRAINT "Requirement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Standard_name_version_key" ON "Standard"("name", "version");

-- CreateIndex
CREATE INDEX "Requirement_standardId_position_idx" ON "Requirement"("standardId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "Requirement_standardId_number_key" ON "Requirement"("standardId", "number");

-- AddForeignKey
ALTER TABLE "Requirement" ADD CONSTRAINT "Requirement_standardId_fkey" FOREIGN KEY ("standardId") REFERENCES "Standard"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
