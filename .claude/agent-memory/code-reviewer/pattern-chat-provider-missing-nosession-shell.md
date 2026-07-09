---
name: pattern-chat-provider-missing-nosession-shell
description: (app)/layout no-session shell renders Header without ChatProvider; Header's unconditional useChatContext() throws
metadata:
  type: project
---

`(app)/layout.tsx` mounts `ChatProvider` only inside the `if (session?.user)` branch. The no-session shell branch (renders for `/my-profile`, `/change-password`, `/forbidden`, or when a session goes invalid mid-view) renders `<Header />` WITHOUT a ChatProvider ancestor. `header.tsx` calls `useChatContext()` unconditionally, and `useChatContext` throws when the context is null → the whole shell crashes.

**Why:** Chat badge was added to Header (chat MessageSquare link + unread badge) which hard-depends on the provider; the provider was placed only in the authenticated branch.

**How to apply:** When reviewing chat/provider placement, verify every layout branch that renders a component calling `useChatContext()` (Header, FloatingChatIcon) is wrapped by ChatProvider. Fix = make Header's context read non-throwing (`useContext(ChatContext)?.totalUnread ?? 0`) OR wrap the no-session shell Header in a provider too. Relates to [[pattern-chat-global-provider-seed-race]].
