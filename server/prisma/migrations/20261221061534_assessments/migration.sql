-- CreateTable
CREATE TABLE "Assessment" (
    "id" SERIAL NOT NULL,
    "orgId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "standardId" INTEGER NOT NULL,
    "type" TEXT NOT NULL,
    "periodStart" TIMESTAMP(3),
    "periodEnd" TIMESTAMP(3),
    "assessor" TEXT,
    "status" TEXT NOT NULL DEFAULT 'In progress',
    "completedAt" TIMESTAMP(3),
    "completedBy" TEXT,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Assessment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RequirementResponse" (
    "id" SERIAL NOT NULL,
    "assessmentId" INTEGER NOT NULL,
    "requirementId" INTEGER NOT NULL,
    "status" TEXT,
    "justification" TEXT,
    "owner" TEXT,
    "dueDate" TIMESTAMP(3),
    "lastTested" TIMESTAMP(3),
    "updatedBy" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RequirementResponse_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResponseEvidence" (
    "id" SERIAL NOT NULL,
    "orgId" INTEGER NOT NULL,
    "responseId" INTEGER NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" INTEGER NOT NULL,
    "addedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ResponseEvidence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_PolicyToRequirement" (
    "A" INTEGER NOT NULL,
    "B" INTEGER NOT NULL,

    CONSTRAINT "_PolicyToRequirement_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateTable
CREATE TABLE "_AssessmentToPaymentChannel" (
    "A" INTEGER NOT NULL,
    "B" INTEGER NOT NULL,

    CONSTRAINT "_AssessmentToPaymentChannel_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE INDEX "Assessment_orgId_archived_idx" ON "Assessment"("orgId", "archived");

-- CreateIndex
CREATE UNIQUE INDEX "RequirementResponse_assessmentId_requirementId_key" ON "RequirementResponse"("assessmentId", "requirementId");

-- CreateIndex
CREATE INDEX "ResponseEvidence_orgId_entityType_entityId_idx" ON "ResponseEvidence"("orgId", "entityType", "entityId");

-- CreateIndex
CREATE UNIQUE INDEX "ResponseEvidence_responseId_entityType_entityId_key" ON "ResponseEvidence"("responseId", "entityType", "entityId");

-- CreateIndex
CREATE INDEX "_PolicyToRequirement_B_index" ON "_PolicyToRequirement"("B");

-- CreateIndex
CREATE INDEX "_AssessmentToPaymentChannel_B_index" ON "_AssessmentToPaymentChannel"("B");

-- AddForeignKey
ALTER TABLE "Assessment" ADD CONSTRAINT "Assessment_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Assessment" ADD CONSTRAINT "Assessment_standardId_fkey" FOREIGN KEY ("standardId") REFERENCES "Standard"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RequirementResponse" ADD CONSTRAINT "RequirementResponse_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "Assessment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RequirementResponse" ADD CONSTRAINT "RequirementResponse_requirementId_fkey" FOREIGN KEY ("requirementId") REFERENCES "Requirement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResponseEvidence" ADD CONSTRAINT "ResponseEvidence_responseId_fkey" FOREIGN KEY ("responseId") REFERENCES "RequirementResponse"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_PolicyToRequirement" ADD CONSTRAINT "_PolicyToRequirement_A_fkey" FOREIGN KEY ("A") REFERENCES "Policy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_PolicyToRequirement" ADD CONSTRAINT "_PolicyToRequirement_B_fkey" FOREIGN KEY ("B") REFERENCES "Requirement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_AssessmentToPaymentChannel" ADD CONSTRAINT "_AssessmentToPaymentChannel_A_fkey" FOREIGN KEY ("A") REFERENCES "Assessment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_AssessmentToPaymentChannel" ADD CONSTRAINT "_AssessmentToPaymentChannel_B_fkey" FOREIGN KEY ("B") REFERENCES "PaymentChannel"("id") ON DELETE CASCADE ON UPDATE CASCADE;
