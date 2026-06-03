-- Group tasks: allow assigned_to to be NULL for parent (group) tasks.
-- Parent tasks created by addMeetingTasks for 2+ recipients have assigned_to = NULL;
-- individual child tasks carry the actual assignee.
ALTER TABLE tasks ALTER COLUMN assigned_to DROP NOT NULL;
