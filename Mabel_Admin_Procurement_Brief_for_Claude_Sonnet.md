# Mabel Procurement Management System (MPMS)

## Product Brief & Implementation Specification for Claude Sonnet

**Document purpose:** Consolidate the available Mabel discussions about
the Admin Procurement function into an implementation-ready brief.\
**Target executor:** Claude Sonnet\
**Product context:** Mabel internal operational systems\
**Status:** Working specification. Items explicitly marked **CONFIRMED**
come from the discussions available in this brief. Items marked
**PROPOSED** are design recommendations to implement only after checking
the existing application and data model.

------------------------------------------------------------------------

# 1. Executive Summary

Build/extend the **Admin Procurement** function as a distinct
operational role and system area. Admin Procurement must not be merged
with either:

-   **Admin Spesialis**, who prepares product/category-level quotation
    inputs and supporting technical/product information.
-   **Purchasing**, who executes the actual purchasing process after an
    approved Purchase Requisition (PR) is handed over.
-   **Admin Sales**, who handles final administrative
    validation/distribution of the released SPH to Sales.
-   **Leader/SPV**, who controls approvals and authorizations according
    to company policy.

The intended high-level flow is:

**Quotation (SPH) → Procurement → Purchasing**

An SPH with status **Released** is a commercial quotation output. It is
**not** an instruction to purchase goods. Purchasing activity begins
only when an actual procurement need has been approved and an approved
PR is passed to Purchasing.

The Procurement function focuses on the commercial and
project-procurement side: reviewing project requirements and price
inputs, negotiating/maintaining deal prices, project costing, margin
control, procurement contract administration, and preparing PRs.

Do not implement Procurement as a copy of the Purchasing workflow.

# 2. System Boundaries and Role Separation

## 2.1 Admin Spesialis

Primary responsibility: - Process product requests by their assigned
product category. - Review/prepare product specifications and product
descriptions. - Collect or attach supplier quotations and supporting
product documents. - Provide supplier and purchase-price references /
initial cost estimates. - Submit completed category tasks so the
quotation can be compiled into an SPH.

Admin Spesialis provides source data and initial inputs. It does **not**
own final project costing, deal-price decisions, or final project margin
decisions.

## 2.2 Admin Procurement

Primary responsibility: - Receive/review released SPH and relevant
project requirements. - Validate commercial inputs, supplier quotations,
and price references. - Coordinate/perform supplier price negotiation
and manage deal-price information. - Prepare and maintain project
costing. - Monitor/control project margin. - Manage procurement-related
contract information and price changes. - Prepare Purchase Requisitions
(PRs) when there is an approved procurement need. - Submit
decisions/requests requiring authorization to Leader/SPV.

Admin Procurement is the commercial/project-procurement control
function. It is not the party that physically executes the purchase
order and goods-receipt workflow.

## 2.3 Purchasing

Primary responsibility: - Receive approved PRs. - Execute supplier
purchasing. - Issue Purchase Orders (POs). - Place orders with
suppliers. - Monitor delivery. - Manage receipt of goods and check
received items against the PO.

Purchasing must not be treated as the owner of project deal price,
project margin, or project costing policy.

## 2.4 Leader / SPV

Primary responsibility: - Approve or reject items requiring approval
according to configured company authority. - Review special pricing /
deal-price requests, margin exceptions, and other controlled commercial
decisions. - Approve PRs where required by the company's approval
matrix.

Do not hard-code approval thresholds or approval levels without finding
existing business rules or receiving explicit configuration.

## 2.5 Admin Sales

Primary responsibility: - Perform final administrative validation and
distribute the Released SPH to the requesting Sales user. - Admin Sales
is not the owner of Procurement costing, deal price, PR, PO, or
goods-receipt tasks.

------------------------------------------------------------------------

# 3. End-to-End Workflow

## 3.1 Quotation workflow upstream of Procurement

1.  Sales submits an SPH request through the Quotation Management System
    (MQMS).
2.  MQMS distributes product items to Admin Spesialis based on product
    category.
3.  Admin Spesialis processes product specifications, supplier quotation
    evidence, and initial price references.
4.  The system compiles the category outputs into one SPH.
5.  Leader/SPV performs the required SPH approval.
6.  After approval/release, Admin Sales validates and distributes the
    SPH to Sales.

## 3.2 Procurement workflow

1.  **Receive Released SPH / project information.** Procurement can
    access the released quotation and its underlying project/product
    details.
2.  **Review commercial inputs.** Check specification, quantity,
    supplier quotation, price source, validity, and initial cost
    information supplied by Admin Spesialis.
3.  **Supplier/deal-price handling.** Coordinate supplier confirmation
    and negotiation; record the commercial outcome and supporting
    evidence.
4.  **Project costing.** Prepare or update project-level cost
    calculations using approved/validated inputs.
5.  **Margin control.** Calculate and review project margin. Escalate
    exceptions or special pricing for Leader/SPV approval.
6.  **Contract administration.** Record relevant procurement contract
    information and changes.
7.  **PR preparation.** When there is an actual approved need to procure
    goods/services, prepare a PR with item, quantity,
    supplier/reference, cost, project, and supporting documents.
8.  **Approval.** Route the PR and any controlled commercial exceptions
    through the configured approval process.
9.  **Handover to Purchasing.** Only approved PRs become actionable for
    Purchasing.
10. **Procurement monitoring.** Monitor the project/commercial status
    and PR handover. Purchasing owns PO issuance, ordering, delivery
    execution, and goods receipt.

**Important rule:** SPH Released does not automatically create a PR or
PO. A quotation may never convert to an order. PR creation must be tied
to a real procurement requirement and approval.

## 3.3 Suggested lifecycle statuses (PROPOSED)

Use existing project/status conventions if already present. Otherwise
consider:

-   `Received`
-   `Under Review`
-   `Awaiting Supplier Confirmation`
-   `Negotiation`
-   `Costing`
-   `Awaiting Approval`
-   `Approved`
-   `Rejected`
-   `On Hold`
-   `PR Draft`
-   `PR Submitted`
-   `PR Approved`
-   `Handed Over to Purchasing`
-   `Closed`

Do not treat these as a mandatory single linear sequence. A project may
require multiple revisions or repeated supplier confirmations. Preserve
status history.

------------------------------------------------------------------------

# 4. Admin Procurement Workspace / Navigation

The following menu is a **PROPOSED** navigation structure derived from
the responsibilities discussed. Before implementing, inspect the
existing application and reuse existing modules where possible.

1.  **Dashboard**
    -   Procurement workload overview.
    -   Projects/SPHs awaiting review.
    -   Supplier confirmations and negotiations in progress.
    -   Costing awaiting completion.
    -   Approval items.
    -   PRs in draft/submitted/approved/handover states.
    -   Overdue follow-ups and expiring price/contract validity.
2.  **SPH / Project Intake**
    -   Released SPH list.
    -   Project details and linked quotation items.
    -   Review status.
    -   Procurement owner / PIC.
    -   Priority and follow-up date.
    -   Link to source MQMS request and SPH document.
3.  **Supplier & Deal Price**
    -   Supplier confirmation.
    -   Negotiation history.
    -   Supplier quotation documents.
    -   Deal-price records.
    -   Price validity and evidence.
    -   Do not confuse deal price with the final selling price in the
        SPH.
4.  **Project Costing**
    -   Project cost breakdown.
    -   Cost inputs and sources.
    -   Additional project costs.
    -   Cost revisions and approval state.
    -   Margin calculation and exception indicators.
5.  **Margin & Commercial Review**
    -   Project selling value / revenue basis.
    -   Total cost basis.
    -   Gross profit and margin.
    -   Target/approved margin if a company rule exists.
    -   Exceptions requiring Leader/SPV review.
    -   Keep formulas configurable; do not invent company margin policy.
6.  **Contract Management**
    -   Procurement-related contract records.
    -   Contract number, counterparty, project, value, dates, status,
        attachments, and change history.
    -   Only implement contract types and legal workflow supported by
        current business requirements.
7.  **Purchase Requisition (PR)**
    -   Create/edit PR draft.
    -   PR item lines.
    -   Submit for approval.
    -   Approval history.
    -   Approved PR handover to Purchasing.
    -   Track handover reference/status without duplicating Purchasing's
        PO and goods-receipt module.
8.  **Reports**
    -   Procurement workload and cycle time.
    -   Project costing status.
    -   Deal-price / supplier negotiation summary.
    -   Margin overview and approved exceptions.
    -   PR volume and approval/handover status.
    -   Export only if supported by existing application patterns.
9.  **Activity / Audit Trail**
    -   User, timestamp, action, entity, old value, new value, reason,
        and related attachment/reference.
    -   Audit records should be append-only for ordinary users.
10. **Notifications**
    -   New Released SPH/project assigned.
    -   Supplier follow-up due.
    -   Price validity expiring.
    -   Costing incomplete.
    -   Approval requested/decision returned.
    -   PR approved/rejected/handed over.
    -   Overdue actions.

Menu labels may be adapted to the existing product's language and
conventions. Do not add redundant menu items if existing modules already
cover them.

------------------------------------------------------------------------

# 5. Recommended Field-Level Requirements

The following is a starting data dictionary. It is intentionally
separated by business object. Inspect existing schema before creating
new collections/tables. Reuse existing product, supplier, user, project,
and quotation entities where possible.

## 5.1 Procurement Project / Intake Record

  Field                     Type             Requirement / Notes
  ------------------------- ---------------- -----------------------------------------------------
  procurement_id            Generated ID     Unique Procurement record
  source_request_id         Relation         Link to original MQMS request
  source_sph_id             Relation         Link to Released SPH
  sph_number                Text/reference   Display source SPH number
  project_name              Text/reference   From source project
  customer_name             Text/reference   From source request
  sales_requestor_id        User relation    Original Sales requester
  project_location          Text             If supplied upstream
  project_deadline          Date             If supplied upstream
  received_at               Datetime         When Procurement receives it
  procurement_pic_id        User relation    Assigned Procurement PIC
  priority                  Enum             Reuse existing priority definitions
  status                    Enum             Use lifecycle statuses above or existing equivalent
  general_notes             Text             Procurement notes
  created_at / updated_at   Datetime         System-managed

## 5.2 Supplier Quotation / Deal-Price Record

  -----------------------------------------------------------------------
  Field                   Type                    Requirement / Notes
  ----------------------- ----------------------- -----------------------
  supplier_quote_id       Generated ID            Unique record

  procurement_id          Relation                Parent project

  product_id / item_id    Relation                Relevant
                                                  product/request line

  supplier_id             Relation                Supplier master
                                                  reference

  supplier_quote_number   Text                    Supplier's quotation
                                                  number

  quote_date              Date                    Supplier quotation date

  valid_until             Date                    Price validity

  currency                Enum/text               Use supported currency
                                                  list

  quoted_unit_price       Decimal                 Supplier's quoted unit
                                                  price

  negotiated_unit_price   Decimal                 Negotiated/deal unit
                                                  price

  quantity                Decimal                 Quoted quantity

  unit                    Text/reference          Unit of measure

  delivery_cost           Decimal                 If separately quoted

  installation_cost       Decimal                 If applicable

  other_cost              Decimal                 If applicable

  negotiation_status      Enum                    Draft / In Progress /
                                                  Agreed / Rejected /
                                                  Expired

  negotiation_notes       Text                    Negotiation details

  evidence_files          File relations          Supplier quotation and
                                                  evidence

  confirmed_by            User relation           User confirming the
                                                  record

  confirmed_at            Datetime                Confirmation timestamp
  -----------------------------------------------------------------------

Do not overwrite historical supplier quotations when a new price
arrives. Create a new version/record or maintain immutable price
history.

## 5.3 Project Costing

Suggested parent-level fields:

  -----------------------------------------------------------------------
  Field                   Type                    Requirement / Notes
  ----------------------- ----------------------- -----------------------
  costing_id              Generated ID            Unique costing version

  procurement_id          Relation                Parent project

  version                 Integer                 Increment for each
                                                  revision

  status                  Enum                    Draft / Review /
                                                  Awaiting Approval /
                                                  Approved / Superseded

  revenue_basis           Decimal                 Revenue/selling-value
                                                  basis; define source

  total_product_cost      Decimal                 Sum of item costs

  delivery_cost           Decimal                 Project delivery costs

  installation_cost       Decimal                 Project installation
                                                  costs

  other_project_cost      Decimal                 Other approved cost
                                                  components

  total_project_cost      Decimal                 Calculated total

  gross_profit            Decimal                 Revenue basis minus
                                                  total cost

  gross_margin_percent    Decimal                 Calculated using agreed
                                                  formula

  costing_notes           Text                    Assumptions and
                                                  explanation

  prepared_by             User relation           Procurement PIC

  reviewed_by             User relation           Reviewer, if applicable

  approved_by             User relation           Approver, if applicable

  approved_at             Datetime                Approval timestamp
  -----------------------------------------------------------------------

Suggested costing line fields:

-   `costing_line_id`
-   `costing_id`
-   `source_item_id`
-   `product_id`
-   `description`
-   `quantity`
-   `unit`
-   `unit_cost`
-   `line_total`
-   `supplier_id`
-   `price_source_id`
-   `notes`

**Formula proposal only:**
`total_project_cost = sum(all approved costing lines and applicable project-level costs)`.\
**Formula proposal only:**
`gross_profit = revenue_basis - total_project_cost`.\
**Formula proposal only:**
`gross_margin_percent = gross_profit / revenue_basis * 100`, with
zero/null revenue handled safely.

Confirm the company's actual definition of margin (gross margin on
revenue versus markup on cost) before production. Do not silently
substitute one for the other.

## 5.4 Commercial / Margin Approval

  -----------------------------------------------------------------------
  Field                   Type                    Requirement / Notes
  ----------------------- ----------------------- -----------------------
  approval_id             Generated ID            Unique approval request

  procurement_id          Relation                Project

  costing_id              Relation                Exact costing version
                                                  reviewed

  approval_type           Enum                    Deal Price / Margin
                                                  Exception / Costing /
                                                  Other

  requested_value         Decimal/text            Relevant requested
                                                  decision

  reason                  Text                    Mandatory justification

  evidence_files          File relations          Supporting evidence

  requested_by            User relation           Procurement user

  approver_id             User relation           Leader/SPV

  decision                Enum                    Pending / Approved /
                                                  Rejected / Returned

  decision_notes          Text                    Approver feedback

  decided_at              Datetime                Decision timestamp
  -----------------------------------------------------------------------

Approval limits, margin floors, and approval routing must come from
existing Mabel policy/configuration. Do not invent numeric thresholds.

## 5.5 Contract Record

  -----------------------------------------------------------------------
  Field                   Type                    Requirement / Notes
  ----------------------- ----------------------- -----------------------
  contract_id             Generated ID            Unique contract

  procurement_id          Relation                Related project

  contract_number         Text                    Contract reference

  contract_title          Text                    Contract title

  counterparty_id         Supplier/customer       Reuse existing party
                          relation                master

  contract_type           Enum/text               Configure from actual
                                                  business needs

  contract_value          Decimal                 If applicable

  start_date              Date                    Contract start

  end_date                Date                    Contract end

  status                  Enum                    Draft / Active /
                                                  Expired / Terminated /
                                                  Completed

  document_files          File relations          Contract and appendices

  notes                   Text                    Notes

  created_by / updated_by User relations          Audit

  created_at / updated_at Datetime                System-managed
  -----------------------------------------------------------------------

Contract management here refers to procurement-related contract
administration. Do not assume this module replaces a dedicated
legal/contract lifecycle system.

## 5.6 Purchase Requisition (PR)

PR header fields:

  ------------------------------------------------------------------------
  Field                    Type                    Requirement / Notes
  ------------------------ ----------------------- -----------------------
  pr_id                    Generated ID            Internal unique ID

  pr_number                Generated number        Human-readable PR
                                                   number

  procurement_id           Relation                Related project

  source_sph_id            Relation                Source SPH, if relevant

  requested_by             User relation           Procurement creator

  request_date             Date/datetime           System-managed

  required_date            Date                    Required delivery date

  delivery_location        Text/reference          Delivery destination

  justification            Text                    Mandatory reason for
                                                   purchase

  estimated_total          Decimal                 Sum of PR lines

  status                   Enum                    Draft / Submitted /
                                                   Returned / Approved /
                                                   Rejected / Handed Over

  approver_id              User relation           Based on approval
                                                   matrix

  approval_notes           Text                    Decision notes

  approved_at              Datetime                Approval timestamp

  purchasing_handover_at   Datetime                Handover timestamp

  purchasing_reference     Text/relation           Reference in Purchasing
                                                   system
  ------------------------------------------------------------------------

PR line fields:

-   `pr_line_id`
-   `pr_id`
-   `source_item_id`
-   `product_id`
-   `description`
-   `specification`
-   `quantity`
-   `unit`
-   `supplier_id` (if determined)
-   `reference_unit_cost`
-   `estimated_line_total`
-   `required_date` (if line-specific)
-   `notes`
-   `attachment_ids`

An approved PR is handed over to Purchasing. Purchasing then owns PO,
supplier order execution, delivery, and goods receipt. Do not add PO
creation or goods-receipt ownership to the Procurement admin screen
unless the existing application explicitly requires a read-only
integration/status view.

------------------------------------------------------------------------

# 6. Dashboard Requirements

Dashboard should prioritize actionable exceptions rather than decorative
charts.

Recommended KPI cards: - Projects / Released SPHs received by
Procurement. - Awaiting review. - Supplier confirmation / negotiation in
progress. - Costing in progress. - Awaiting Leader/SPV approval. - PR
drafts / submitted. - Approved PRs awaiting handover. - Overdue
follow-ups.

Recommended dashboard sections: 1. **My Procurement Worklist** ---
project, SPH number, customer, PIC, status, priority, next action, due
date. 2. **Pending Actions** --- missing supplier quote, price
confirmation, costing review, approval, or PR follow-up. 3. **Supplier
Follow-up** --- supplier, project/item, last contact, next follow-up
date, status. 4. **Costing & Margin Snapshot** --- only show values the
user is authorized to see. 5. **Approval Tracker** --- approval type,
project, requester, approver, submitted date, status. 6. **PR Tracker**
--- PR number, project, estimated value, approval status, Purchasing
handover status. 7. **Recent Activity** --- recent edits, negotiation
updates, costing versions, approvals, and PR events.

Filters: - Date range - Project/customer - SPH number - Procurement
PIC - Supplier - Status - Priority

Role-based visibility is mandatory. Do not expose sensitive supplier
cost, deal price, margin, or contract data to users without
authorization.

------------------------------------------------------------------------

# 7. Business Rules and Controls

1.  **SPH Released is not a purchase order.** It must not automatically
    create a PR or PO.
2.  **PR requires a real procurement need.** Require project linkage and
    justification.
3.  **PR approval precedes Purchasing execution.** Purchasing should not
    receive an actionable PR before approval.
4.  **Procurement owns commercial project controls.** Costing,
    deal-price records, margin monitoring, and procurement-side contract
    administration belong here.
5.  **Purchasing owns purchase execution.** PO, order placement,
    delivery execution, and goods receipt belong to Purchasing.
6.  **Admin Spesialis supplies inputs.** Product specs, supplier quote
    evidence, and initial purchase-price references are inputs, not
    final project commercial decisions.
7.  **Leader/SPV approvals are configurable.** Do not invent approval
    limits or thresholds.
8.  **Keep price history.** Do not destructively overwrite historical
    supplier quotations, negotiated prices, or approved costing
    versions.
9.  **Version costing.** Every submitted/revised costing should preserve
    its version and approval relationship.
10. **Audit important changes.** Record actor, timestamp, before/after
    values, and reason for sensitive price, costing, contract, and PR
    changes.
11. **Validate data.** Prevent negative quantities/prices, invalid
    dates, missing required PR justification, and invalid calculations.
12. **Handle currency and rounding consistently.** Follow existing
    application conventions; do not assume currency conversion unless
    currently supported.
13. **Enforce authorization server-side.** Hiding UI controls is not
    sufficient.
14. **Preserve source links.** Every Procurement project should be
    traceable to its source MQMS request and SPH.
15. **Avoid duplicate master data.** Reuse existing users, suppliers,
    products, customers, projects, and files where available.

------------------------------------------------------------------------

# 8. Permissions Matrix (Starting Point)

This is a proposed baseline. Reconcile it with Mabel's actual
role/permission model before implementation.

  -----------------------------------------------------------------------------------------------
  Capability      Admin Spesialis         Admin          Purchasing       Leader/SPV  Admin Sales
                                    Procurement                                      
  ------------- ----------------- ------------- ------------------- ---------------- ------------
  View own                    Yes    No/limited                  No              Yes           No
  category task                                                                      

  Submit                      Yes            No                  No           Review           No
  category                                                                           
  quotation                                                                          
  data                                                                               

  View Released     As authorized           Yes   Limited/reference              Yes          Yes
  SPH                                                                                

  Manage          Input/reference           Yes Execution reference   Approve/review           No
  supplier                   only                                                    
  deal-price                                                                         
  records                                                                            

  Prepare              Input only           Yes                  No   Review/approve           No
  project                                                                            
  costing                                                                            

  View project         No/limited           Yes                  No              Yes           No
  margin                                                                             

  Approve                      No            No                  No              Yes           No
  margin                                                                             
  exception                                                                          

  Manage                       No           Yes          No/limited           Review           No
  procurement                                                                        
  contract                                                                           

  Create PR                    No           Yes                  No   Review/approve           No

  Approve PR                   No  Request only                  No          Yes, if           No
                                                                          authorized 

  Execute PO                   No            No                 Yes    As authorized           No

  Track                        No  Read-only if                 Yes     Read-only if           No
  delivery /                             needed                               needed 
  goods receipt                                                                      

  Distribute                   No            No                  No        Oversight          Yes
  released SPH                                                                       
  -----------------------------------------------------------------------------------------------

Do not use this table as a substitute for the existing access-control
system. Implement granular permissions if the current app supports them.

------------------------------------------------------------------------

# 9. Integration Requirements

## MQMS → Procurement

Procurement should receive or access: - Source request ID and SPH
ID/number. - Released SPH document/version. - Project/customer/Sales
information. - Product lines, quantities, units, specifications, and
category. - Admin Spesialis' supplier quotation attachments and initial
price references. - Approval/release status and timestamps.

Use stable IDs/relations rather than copying data into a second
independent record. If a snapshot is needed for audit, preserve the
source version and timestamp.

## Procurement → Purchasing

Handover only: - Approved PR ID/number. - Project reference. - Approved
PR line items and quantities. - Supplier/reference price information
where available. - Required delivery date/location. - Supporting
documents. - Approval evidence. - Handover timestamp and
recipient/system reference.

Purchasing should return relevant status/reference information if
integration exists, such as PO reference, order status, delivery status,
and goods receipt status. Procurement should not edit Purchasing-owned
execution records.

------------------------------------------------------------------------

# 10. UX / Form Design Principles

-   Use a clean, professional, enterprise admin interface consistent
    with existing Mabel applications.
-   Make project and SPH references visible throughout the workflow.
-   Use tables for worklists and item lines; use detail pages/drawers
    for full records.
-   Use clear status badges and overdue indicators.
-   Provide search, filters, sorting, and pagination for large lists.
-   Support draft saving for costing and PR.
-   Use explicit confirmation for submit, approval, rejection, and
    handover actions.
-   Require a reason when rejecting, returning, changing a deal price,
    revising costing, or putting work on hold.
-   Show calculation breakdowns and source evidence; do not show only a
    final total.
-   Separate internal notes from information visible to Sales or
    suppliers.
-   Make attachments downloadable only for authorized users.
-   Provide empty, loading, error, and permission-denied states.
-   Ensure forms are usable on desktop first, while remaining
    responsive.

------------------------------------------------------------------------

# 11. Reporting and Metrics

Potential metrics: - Procurement processing time from SPH receipt to
review completion. - Supplier confirmation turnaround time. -
Negotiation duration. - Costing completion time. - Number/value of
projects awaiting approval. - Approved vs rejected/returned costing
requests. - Margin distribution, subject to authorization. - PR approval
cycle time. - Approved PRs awaiting Purchasing handover. - Supplier
quotation expiry / follow-up rate.

Metric definitions must be documented. Do not calculate team performance
using ambiguous timestamps or statuses.

------------------------------------------------------------------------

# 12. Implementation Instructions for Claude Sonnet

Before changing code:

1.  Inspect the repository, current application architecture, routes,
    components, database schema/models, authentication, role/permission
    implementation, and existing UI conventions.
2.  Identify whether MQMS, Procurement, and Purchasing already have
    partial implementations. Reuse and extend them instead of creating
    duplicate modules.
3.  Map current entities and fields to this brief. Produce a short gap
    analysis before implementation.
4.  Identify existing source-of-truth entities for users, roles,
    suppliers, products, customers, projects, SPH requests, quotations,
    files, and approvals.
5.  Confirm how the current app generates IDs/numbers, handles uploads,
    audit logs, dates, currency, and notifications.
6.  Do not assume the stack from this brief. Follow the actual
    repository. If the repository is the known MabelHub Next.js/MongoDB
    application, follow its existing conventions and verify the actual
    current implementation before making changes.
7.  Do not create fake production data, hard-code example supplier
    prices, invent approval thresholds, or fabricate business rules.
8.  Do not expose secrets, environment variables, database credentials,
    or private customer/supplier information in logs or UI.
9.  Enforce authorization in server-side handlers/actions as well as in
    the UI.
10. Add validation, error handling, and audit logging for sensitive
    actions.
11. Preserve backward compatibility and avoid unrelated refactors.
12. Add or update tests for role access, lifecycle transitions, costing
    formulas, PR approval, and Procurement-to-Purchasing handover.
13. If a business rule is unknown and materially affects implementation,
    do not guess. Mark it as a decision required and implement a safe
    configurable placeholder only if appropriate.

## Suggested implementation phases

### Phase 1 --- Discovery and design

-   Repository and schema audit.
-   Existing workflow map.
-   Role/permission gap analysis.
-   Data model proposal.
-   Screen/navigation proposal.
-   List of unresolved business decisions.

### Phase 2 --- Procurement foundation

-   Procurement project intake linked to Released SPH.
-   Procurement worklist/dashboard.
-   Assignment and status tracking.
-   Supplier quotation/deal-price records with history.

### Phase 3 --- Costing and commercial control

-   Costing header and line items.
-   Costing versioning.
-   Margin calculation using confirmed company formula.
-   Leader/SPV approval workflow and audit history.

### Phase 4 --- Contract and PR

-   Procurement contract records and attachments.
-   PR draft and item lines.
-   PR approval.
-   Approved PR handover to Purchasing.

### Phase 5 --- Reporting and hardening

-   Dashboard metrics and reports.
-   Notifications and overdue follow-ups.
-   Permission/security tests.
-   Integration tests and user acceptance testing.

Do not attempt all phases in one uncontrolled code change. Implement in
small, reviewable steps.

------------------------------------------------------------------------

# 13. Decisions Still Required from Mabel

The discussions establish the role separation and broad
responsibilities, but do not establish all detailed business rules.
Confirm these before finalizing production behavior:

1.  **Procurement intake trigger:** Does every Released SPH appear in
    Procurement automatically, or only SPHs/projects selected for
    follow-up?
2.  **Procurement PIC assignment:** Automatic assignment, manual
    assignment by Leader, or hybrid?
3.  **Supplier sourcing ownership:** Which supplier-search and
    quotation-collection activities remain with Admin Spesialis versus
    Procurement for each category/project?
4.  **Deal price definition:** Confirm whether deal price means
    negotiated supplier purchase price, customer/project selling price,
    or a separately defined commercial term in Mabel.
5.  **Costing formula:** Confirm all cost components and whether margin
    means gross margin on revenue or markup on cost.
6.  **Margin policy:** Confirm target margin, exception thresholds, and
    approver matrix. Do not invent values.
7.  **Contract scope:** Confirm which contract types/documents
    Procurement manages and whether legal review is required.
8.  **PR trigger:** Confirm what event creates a genuine procurement
    need and who can initiate a PR.
9.  **PR approval matrix:** Confirm approval levels and thresholds.
10. **Purchasing integration:** Confirm whether the systems share a
    database/API or use a manual handover/reference.
11. **Currency, tax, shipping, installation, and other cost rules:**
    Confirm required fields and calculation treatment.
12. **Visibility:** Confirm which Procurement fields and documents may
    be visible to Admin Spesialis, Sales, Purchasing, and Leader/SPV.

Until these decisions are confirmed, implement only the confirmed role
boundaries and safe, configurable workflows.

------------------------------------------------------------------------

# 14. Definition of Done

The Procurement implementation is acceptable when:

-   Admin Procurement is clearly separated from Admin Spesialis and
    Purchasing.
-   A Released SPH can be traced to its original MQMS request and
    project.
-   Procurement can review supplier quotations and maintain deal-price
    history.
-   Procurement can prepare versioned project costing.
-   Costing and margin calculations use confirmed formulas and are
    auditable.
-   Approval actions are role-protected and recorded.
-   Procurement can manage relevant contract records and supporting
    documents.
-   Procurement can create and submit PRs with item-level details.
-   Only approved PRs can be handed over as actionable work to
    Purchasing.
-   Procurement does not own PO issuance, order execution, or goods
    receipt.
-   Sensitive cost, deal-price, margin, and contract information is
    protected by server-side permissions.
-   No SPH Released automatically triggers a purchase.
-   Tests cover the main permissions and workflow transitions.

**Final instruction:** Treat this document as the business brief, not
permission to invent missing company policy. First inspect the existing
Mabel application, report the gap analysis and unresolved decisions,
then implement the confirmed scope incrementally.
