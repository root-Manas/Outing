# Friday Go/No-Go QA Matrix

Use this as the final multi-user sanity pass before release.

## Scope
- Chat
- Posts and comments
- Outings visibility
- Profile discovery

## Test Roles
- `Owner`: creator of the content or outing
- `Member`: logged-in user with normal access
- `Visitor`: logged-in user with no direct relationship to the target
- `Stranger`: fresh account with no follows, no group membership, no prior chat

## Pass Rule
- Every row must pass on at least 2 devices or 2 sessions.
- Any privacy leak, wrong visibility, or broken write is a fail.

## Matrix

| Area | Scenario | Actors | Steps | Expected result | Pass/Fail |
|---|---|---|---|---|---|
| Chat | Start direct chat | Owner + Stranger | Open profile -> start direct conversation -> send message | Conversation is created once, message appears for both users | Pass if create/send/read all succeed |
| Chat | Reply in thread | Owner + Member | Send message -> reply to the message | Reply is nested correctly and visible after refresh | Pass if parent-child link persists |
| Chat | Edit message | Owner | Edit own message | Edited text is shown everywhere after refresh | Pass if only author can edit |
| Chat | Delete message | Owner | Delete own message | Message is removed or marked deleted consistently | Pass if no ghost copy remains |
| Chat | Reaction | Member | Add and remove emoji reaction | Reaction count/state updates in real time or on refresh | Pass if toggle is reversible |
| Posts/comments | Create post | Owner | Publish post with current media/text path | Post appears in feed and own profile | Pass if post is retrievable after refresh |
| Posts/comments | Add comment | Member | Open post -> add comment -> refresh | Comment is visible under the post and count increments | Pass if comment survives refresh |
| Posts/comments | Reply to comment | Member | Add reply to existing comment | Reply stays attached to the parent comment | Pass if nesting is correct |
| Posts/comments | Cross-user visibility | Visitor | View another user's post/comments | Public content is visible, private content is not | Pass if RLS/visibility matches policy |
| Outings visibility | Public outing discoverability | Visitor | Search feed or nearby outings | Public outing is visible to non-members | Pass if outing shows up for eligible users |
| Outings visibility | Private outing hidden | Visitor | Open feed/search for a private outing | Private outing is not visible unless invited/member | Fail if it appears anywhere public |
| Outings visibility | Member access | Member | Join or view member-only outing | Outing is visible and attendance state is correct | Pass if access matches membership |
| Outings visibility | RSVP update | Member | Join then leave outing | Attendance state updates and persists | Pass if state matches DB after refresh |
| Profile discovery | Search by username/name | Stranger | Search people by partial name or username | Relevant profiles are returned, irrelevant ones are minimized | Pass if results are stable after debounce |
| Profile discovery | Public profile open | Visitor | Open public profile from search | Public fields render correctly | Pass if no private fields leak |
| Profile discovery | Self profile | Owner | Open own profile and edit-safe fields | Own profile shows full editable state | Pass if save/reload preserves changes |

## Quick Failure Triggers
- Private outing visible to a stranger
- Chat message loss after refresh
- Comment count diverges from actual comments
- Search returns stale or duplicate users
- Profile reveals email, phone, or other private fields
