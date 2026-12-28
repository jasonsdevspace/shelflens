# Security

## Reporting a vulnerability

Please report security issues privately through
[GitHub's private vulnerability reporting](https://github.com/jasonsdevspace/shelflens/security/advisories/new)
rather than in a public issue.

## Supported versions

The engine, `@jasonsdevspace/shelflens`, gets fixes in a new release on npm's `latest` tag. Older
versions and prereleases are not patched, so upgrade to pick up a fix. The API, the server and the
storefront are not published as packages. Their fixes land on main and in the live demo.

## What is in scope

This is a demonstration project, not a deployed service. Reports about the code are welcome,
especially anything that shows one customer group a price or a product meant for another, gets
past the API's query limits, or lets a crafted query do more work than the limits allow.

## Dependencies and licenses

What ships is the engine, which depends on nothing, and the demo. The demo's pages carry React, my
design system, design-kit, and the script that counts visits, its widget carries React and
design-kit, and its service worker carries GraphQL. All of that code is under the MIT license. The
font of Jasonby's headings is under the SIL Open Font License, and its license and notice ship with
it.

The tools used to build and check the project are not shipped. Among them, the accessibility checker
and a CSS parser are under the Mozilla Public License, and a package the Lighthouse audit depends on
is under the Functional Source License. All are accepted for tools that run only in development. A
moderate advisory in a pattern matcher that the lint and code generation tools depend on waits for
the code generation tools to allow the fixed version, and touches nothing that ships.
