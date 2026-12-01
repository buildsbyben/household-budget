# Publication checklist

This repository is public. The checklist below applies when reviewing release contents or preparing a separate publication. Project code is licensed under the [MIT License](../LICENSE); third-party licenses remain applicable.

Publication and release review:

- Confirm LICENSE and package metadata agree on MIT, and preserve third-party notices.
- Audit the exact final Git refs, file contents, assets, commit metadata and hosting metadata for secrets and private information.
- Rehearse installation, upgrade and recovery with disposable data in an independent account. Local tests do not establish provider-level disaster recovery.
- Enable and verify GitHub private vulnerability reporting, including my notification settings, as described in [the security policy](../SECURITY.md). Confirm support/contribution policy without publishing personal contact information by assumption.
- Review repository protections and Actions permissions. Contributor checks must remain credential-free.
- Explicitly approve public visibility. Publishing source does not authorize deploying an installation.

Keep machine paths, personal deployment URLs, internal review logs and household data out of source and issue attachments. This repository must contain only its own reviewed source history; never merge private development ancestry into it.
