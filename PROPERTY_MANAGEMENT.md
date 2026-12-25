# SuiteLease property management

Deploy the backend dependencies from the lockfile on the target platform. Sharp uses native binaries. No storage API key is needed. Allow the service account to create MongoDB indexes on startup. Configure the reverse proxy to accept 9 MiB JSON requests on POST /portfolio/units. Route GET /property-images/* to this server and allow the API origin in the website image policy.

Existing apartments stay public when published is absent. Do not set a default of false on legacy documents. Owner access requires a Firebase UID matching the account with approved ownership. Admins review access at /dashboard/admin/owners. They can assign unclaimed, non-sample legacy apartments at /dashboard/admin/properties. Assignment grants management access. It does not change existing lease identifiers. New buildings and units belong to the approved owner who creates them.

Owners use /dashboard/owner. Building names and addresses appear publicly on approval. Building and unit identity are fixed after submission. New numbers use the building code and unit number. Prices are whole USD per month. Submit edits to replace the pending version. Admins can publish that revision or send it back with a note. The live version stays available until approval or an owner pause. A pause withdraws pending review and hides the apartment. Resubmit to publish again. Existing lease and invoice records stay separate.

The apartments collection holds approved listing fields and a private management subdocument with drafts, review state and up to five optimized WebP images per version. Include it in backup sizing. The public catalog must exclude management, buildingId and ownerUid. Serve only approved images through the image endpoint. The earlier listing request form remains a contact queue and cannot grant account access or publish listings.

Before production rollout, verify indexes, backups and upload limits in staging. Run npm test using simulated identities. Check that declined edits leave the original price and photos public and paused listings cannot receive new lease applications.
