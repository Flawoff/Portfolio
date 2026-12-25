import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const supabase = createClient(
  "https://fqbcirowkbwrcfhniglt.supabase.co",
  "sb_publishable_SmkkV6OvmgjUzUcERnwfjw_73XgerXE",
);
const $ = (selector) => document.querySelector(selector);
const authForm = $("#comment-auth-form");
const usernameInput = $("#comment-username");
const passwordInput = $("#comment-password");
const commentForm = $("#comment-form");
const commentText = $("#comment-text");
const commentsList = $("#comments-list");
const commentStatus = $("#comment-status");
const replyContext = $("#comment-reply-context");
const cancelReplyButton = $("#comment-cancel-reply");
const postCommentButton = $("#post-comment-button");
const sessionBox = $("#comment-session");
const sessionName = $("#comment-session-name");
const ownerTools = $("#comment-owner-tools");
const resetForm = $("#comment-reset-form");
let currentUser = null;
let currentUsername = "";
let isOwner = false;
let replyToId = null;

function setStatus(message) {
  commentStatus.textContent = message;
}

function clearReply() {
  replyToId = null;
  replyContext.hidden = true;
  replyContext.textContent = "";
  cancelReplyButton.hidden = true;
  postCommentButton.textContent = "Post comment";
}

async function getFunctionErrorMessage(error) {
  const response = error.context;
  if (response instanceof Response) {
    let responseText = "";
    try {
      responseText = await response.clone().text();
    } catch (parseError) {
      console.error("Could not read the Edge Function response:", parseError);
    }

    if (responseText) {
      try {
        const body = JSON.parse(responseText);
        const message = body.error || body.message || body.msg;
        if (typeof message === "string") {
          return `HTTP ${response.status}: ${message}`;
        }
      } catch {
        return `HTTP ${response.status}: ${responseText.slice(0, 240)}`;
      }
    }
    return `HTTP ${response.status}: ${error.message}`;
  }
  return error.message;
}

function loginEmail(username) {
  return `${username.toLowerCase()}@username-login.invalid`;
}

function clearComments(message) {
  commentsList.replaceChildren();
  const empty = document.createElement("div");
  empty.className = "card comments-empty";
  empty.textContent = message;
  commentsList.append(empty);
}

async function loadComments() {
  const { data, error } = await supabase
    .from("comments")
    .select(
      "id, author_id, body, reply_to, created_at, profiles!comments_author_id_fkey(username)",
    )
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    clearComments("Comments could not be loaded. Please try again later.");
    setStatus(`Could not load comments: ${error.message}`);
    return;
  }

  if (!data.length) {
    clearComments("No comments yet. Be the first to leave one.");
    return;
  }

  const authorIds = [...new Set(data.map((comment) => comment.author_id))];
  const { data: adminRows, error: rolesError } = await supabase.rpc(
    "get_comment_admin_ids",
    { author_ids: authorIds },
  );
  if (rolesError) {
    clearComments("Comment roles could not be loaded. Please try again later.");
    setStatus(`Could not load comment roles: ${rolesError.message}`);
    return;
  }
  const adminIds = new Set(adminRows.map((admin) => admin.user_id));

  const commentsById = new Map(
    data.map((comment) => [comment.id, { ...comment, replies: [] }]),
  );
  const roots = [];
  data.forEach((comment) => {
    const current = commentsById.get(comment.id);
    const parent = comment.reply_to
      ? commentsById.get(comment.reply_to)
      : null;
    if (parent && !parent.reply_to) parent.replies.push(current);
    else roots.push(current);
  });

  commentsList.replaceChildren();
  roots.forEach((comment) => {
    const renderComment = (entry, isReply = false) => {
      const item = document.createElement("article");
      item.className = `card comment-item${isReply ? " comment-reply" : ""}`;

      const head = document.createElement("header");
      const identity = document.createElement("div");
      identity.className = "comment-identity";
      const name = document.createElement("strong");
      name.textContent = entry.profiles.username;
      const role = document.createElement("span");
      const authorIsOwner = adminIds.has(entry.author_id);
      role.className = [
        "comment-role",
        authorIsOwner ? "comment-role-owner" : "comment-role-guest",
      ].join(" ");
      role.textContent = authorIsOwner ? "Owner" : "Guest";
      identity.append(name, role);
      const created = new Date(entry.created_at);
      const date = document.createElement("time");
      date.dateTime = entry.created_at;
      date.textContent = Number.isNaN(created.getTime())
        ? ""
        : `${created.toLocaleDateString(undefined, {
            year: "numeric",
            month: "short",
            day: "numeric",
          })} · ${created.toLocaleTimeString(undefined, {
            hour: "2-digit",
            minute: "2-digit",
            hourCycle: "h23",
          })}`;

      head.append(identity, date);
      if ((currentUser && !entry.reply_to) || isOwner) {
        const actions = document.createElement("div");
        actions.className = "comment-actions";
        if (currentUser && !entry.reply_to) {
          const replyButton = document.createElement("button");
          replyButton.className = "chip";
          replyButton.type = "button";
          replyButton.textContent = "Reply";
          replyButton.addEventListener("click", () => {
            replyToId = entry.id;
            replyContext.textContent = `Replying to ${entry.profiles.username}`;
            replyContext.hidden = false;
            cancelReplyButton.hidden = false;
            postCommentButton.textContent = "Send reply";
            commentText.focus();
          });
          actions.append(replyButton);
        }
        if (isOwner) {
          const deleteButton = document.createElement("button");
          deleteButton.className = "chip comment-delete";
          deleteButton.type = "button";
          deleteButton.textContent = "Delete";
          deleteButton.setAttribute(
            "aria-label",
            `Delete comment by ${entry.profiles.username}`,
          );
          deleteButton.addEventListener("click", async () => {
            deleteButton.disabled = true;
            const { error } = await supabase
              .from("comments")
              .delete()
              .eq("id", entry.id);
            if (error) {
              deleteButton.disabled = false;
              setStatus(`Could not delete the comment: ${error.message}`);
              return;
            }
            if (replyToId === entry.id) clearReply();
            setStatus("Comment deleted.");
            await loadComments();
          });
          actions.append(deleteButton);
        }
        head.append(actions);
      }

      const text = document.createElement("p");
      text.textContent = entry.body;
      item.append(head, text);
      return item;
    };

    const item = renderComment(comment);
    if (comment.replies.length) {
      const replies = document.createElement("div");
      replies.className = "comment-replies";
      comment.replies.forEach((reply) => {
        replies.append(renderComment(reply, true));
      });
      item.append(replies);
    }
    commentsList.append(item);
  });
}

cancelReplyButton.addEventListener("click", clearReply);

async function updateSession(user) {
  if (currentUser?.id !== user?.id) clearReply();
  currentUser = user;
  currentUsername = "";
  isOwner = false;

  if (!user) {
    authForm.hidden = false;
    sessionBox.hidden = true;
    ownerTools.hidden = true;
    commentForm.hidden = true;
    await loadComments();
    return;
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("username")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError || !profile) {
    authForm.hidden = false;
    sessionBox.hidden = true;
    ownerTools.hidden = true;
    commentForm.hidden = true;
    setStatus(
      `Could not load your account profile: ${profileError?.message || "profile not found"}`,
    );
    await loadComments();
    return;
  }

  currentUsername = profile.username;
  const { data: admin, error: adminError } = await supabase
    .from("comment_admins")
    .select("user_id")
    .eq("user_id", user.id)
    .maybeSingle();
  if (adminError) {
    authForm.hidden = true;
    sessionBox.hidden = false;
    sessionName.textContent = currentUsername;
    ownerTools.hidden = true;
    commentForm.hidden = false;
    setStatus(`Could not check comment permissions: ${adminError.message}`);
    await loadComments();
    return;
  }

  isOwner = Boolean(admin);
  authForm.hidden = true;
  sessionBox.hidden = false;
  ownerTools.hidden = !isOwner;
  sessionName.textContent = currentUsername;
  commentForm.hidden = false;
  setStatus("");
  await loadComments();
}

authForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const action = event.submitter?.value;
  const username = usernameInput.value.trim().toLowerCase();
  const password = passwordInput.value;

  if (!/^[a-z0-9_]{3,24}$/.test(username)) {
    setStatus("Use a nickname of 3–24 letters, numbers, or underscores.");
    return;
  }
  if (new TextEncoder().encode(password).length < 10) {
    setStatus("Use a password with at least 10 characters.");
    return;
  }

  setStatus(action === "register" ? "Creating your account…" : "Signing in…");
  if (action === "register") {
    const { error: registrationError } = await supabase.functions.invoke(
      "register-user",
      { body: { username, password } },
    );
    if (registrationError) {
      setStatus(
        `Registration failed: ${await getFunctionErrorMessage(registrationError)}`,
      );
      return;
    }
  }

  const { error } = await supabase.auth.signInWithPassword({
    email: loginEmail(username),
    password,
  });
  if (error) {
    setStatus(
      action === "register"
        ? `Account created, but sign-in failed: ${error.message}`
        : `Sign-in failed: ${error.message}`,
    );
    return;
  }
  passwordInput.value = "";
  setStatus("");
});

$("#comment-signout").addEventListener("click", async () => {
  const { error } = await supabase.auth.signOut();
  if (error) {
    setStatus(`Could not sign out: ${error.message}`);
    return;
  }
  setStatus("Signed out.");
});

resetForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!isOwner) {
    setStatus("Only the site owner can reset passwords.");
    return;
  }

  const username = $("#reset-username").value.trim().toLowerCase();
  const password = $("#reset-password").value;
  if (!/^[a-z0-9_]{3,24}$/.test(username)) {
    setStatus("Enter a valid account nickname.");
    return;
  }
  if (new TextEncoder().encode(password).length < 10) {
    setStatus("Use a password with at least 10 characters.");
    return;
  }

  const { error } = await supabase.functions.invoke("admin-reset-password", {
    body: { username, password },
  });
  if (error) {
    setStatus(`Password reset failed: ${await getFunctionErrorMessage(error)}`);
    return;
  }
  resetForm.reset();
  setStatus(`Password reset for ${username}.`);
});

commentForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!currentUser) {
    setStatus("Sign in before posting a comment.");
    return;
  }
  const body = commentText.value.trim();
  if (!body) {
    setStatus("Write a comment before posting.");
    return;
  }
  if (body.length > 500) {
    setStatus("Comments can be up to 500 characters.");
    return;
  }

  const { error } = await supabase
    .from("comments")
    .insert({
      author_id: currentUser.id,
      body,
      reply_to: replyToId,
    });
  if (error) {
    if (error.code === "23514") {
      setStatus("This comment contains a blocked term.");
      return;
    }
    setStatus(`Could not post your comment: ${error.message}`);
    return;
  }

  commentText.value = "";
  clearReply();
  setStatus("Comment posted.");
  await loadComments();
});

supabase.auth.onAuthStateChange((_event, session) => {
  setTimeout(() => {
    updateSession(session?.user || null).catch((error) => {
      console.error("Could not update the comment account:", error);
      setStatus("Could not load account information. Please reload the page.");
    });
  }, 0);
});

const { data: initialSession, error: sessionError } =
  await supabase.auth.getSession();
if (sessionError) {
  setStatus(`Could not restore your sign-in: ${sessionError.message}`);
} else {
  await updateSession(initialSession.session?.user || null);
}

supabase
  .channel("portfolio-comments")
  .on(
    "postgres_changes",
    { event: "*", schema: "public", table: "comments" },
    () => loadComments(),
  )
  .subscribe((status) => {
    if (status === "CHANNEL_ERROR") {
      console.error("Live comment updates are unavailable.");
    }
  });
