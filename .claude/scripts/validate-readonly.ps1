$json = [Console]::In.ReadToEnd() | ConvertFrom-Json
$cmd = $json.tool_input.command
if ($cmd -imatch '\b(INSERT|UPDATE|DELETE|DROP|CREATE|ALTER|TRUNCATE)\b') {
  [Console]::Error.WriteLine("Blocked: zuvhun SELECT zovshoorno")
  exit 2
}
exit 0