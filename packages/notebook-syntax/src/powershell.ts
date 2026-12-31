import { execFile } from 'node:child_process'

// Only parse stdin. Never evaluate AST values or invoke user script blocks.
const parserScript = String.raw`
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = New-Object System.Text.UTF8Encoding($false)
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
Import-Module "$PSHOME\Modules\Microsoft.PowerShell.Utility\Microsoft.PowerShell.Utility.psd1" -ErrorAction Stop
function Read-Literal {
  param([object]$node, [int]$position = 0)
  if ($node -is [System.Management.Automation.Language.CommandExpressionAst]) { return Read-Literal $node.Expression $position }
  if ($node -is [System.Management.Automation.Language.StringConstantExpressionAst]) { return ,@($node.Value) }
  if ($node -is [System.Management.Automation.Language.ConstantExpressionAst]) { return ,@([string]$node.Value) }
  if ($includeMutationEvidence -and $node -is [System.Management.Automation.Language.VariableExpressionAst] -and $node.VariablePath.UserPath -in @('true', 'false')) { return ,@($node.VariablePath.UserPath) }
  if ($node -is [System.Management.Automation.Language.VariableExpressionAst]) {
    $name = $node.VariablePath.UserPath
    $entry = $literalAssignments | Where-Object { $_.name -eq $name -and $_.offset -lt $position } | Sort-Object offset -Descending | Select-Object -First 1
    if ($null -ne $entry) { return ,@([string]$entry.value) }
    return ,@($null)
  }
  if ($node -is [System.Management.Automation.Language.ExpandableStringExpressionAst] -and $node.NestedExpressions.Count -eq 0) { return ,@($node.Value) }
  if ($node -is [System.Management.Automation.Language.CommandParameterAst]) {
    $values = @('-' + $node.ParameterName)
    if ($null -ne $node.Argument) { $values += Read-Literal $node.Argument $position }
    return ,$values
  }
  if ($node -is [System.Management.Automation.Language.ArrayLiteralAst]) {
    $values = @()
    foreach ($element in $node.Elements) { $values += Read-Literal $element $position }
    return ,$values
  }
  return ,@($null)
}
try {
  $tokens = $null
  $errors = $null
  $ast = [System.Management.Automation.Language.Parser]::ParseInput([Console]::In.ReadToEnd(), [ref]$tokens, [ref]$errors)
  if ($errors.Count -gt 0) { throw 'Shell search scope denied: PowerShell syntax could not be parsed.' }
  # Resolve only top-level, single literal assignments. Anything influenced by the environment, a
  # command, a condition, or a function remains unresolved and is rejected by the host scope check.
  $literalAssignments = @()
  foreach ($statement in $ast.EndBlock.Statements) {
    if ($statement -isnot [System.Management.Automation.Language.AssignmentStatementAst]) { continue }
    if ($statement.Operator -ne [System.Management.Automation.Language.TokenKind]::Equals) { continue }
    if ($statement.Left -isnot [System.Management.Automation.Language.VariableExpressionAst]) { continue }
    $name = $statement.Left.VariablePath.UserPath
    if ($name -notmatch '^[A-Za-z_][A-Za-z0-9_]*$') { continue }
    $value = Read-Literal $statement.Right $statement.Extent.StartOffset
    if ($value.Count -eq 1 -and $null -ne $value[0]) {
      $literalAssignments += @{ name = $name; value = [string]$value[0]; offset = $statement.Extent.StartOffset }
    }
  }
  $commands = @($ast.FindAll({param($node) $node -is [System.Management.Automation.Language.CommandAst]}, $true) | ForEach-Object {
    $arguments = @()
    foreach ($element in $_.CommandElements | Select-Object -Skip 1) { $arguments += Read-Literal $element $_.Extent.StartOffset }
    $name = $_.GetCommandName()
    if ($null -eq $name -and $_.CommandElements.Count -gt 0) {
      $resolved = Read-Literal $_.CommandElements[0] $_.Extent.StartOffset
      if ($resolved.Count -eq 1 -and $null -ne $resolved[0]) { $name = [string]$resolved[0] }
    }
    $entry = @{ name = $name; arguments = $arguments }
    if ($includeMutationEvidence) {
      $entry.source = $_.Extent.Text
      $entry.line = $_.Extent.StartLineNumber
    }
    $entry
  })
  if ($includeMutationEvidence) {
    $commands += @($ast.FindAll({param($node) $node -is [System.Management.Automation.Language.InvokeMemberExpressionAst]}, $true) | ForEach-Object {
      $member = Read-Literal $_.Member
      $name = if ($null -eq $member[0]) { '@dynamic-member' } else { '@member:' + $member[0] }
      $arguments = @($_.Extent.Text)
      if ($_.Static -and $_.Expression -is [System.Management.Automation.Language.TypeExpressionAst] -and $_.Expression.TypeName.FullName -match '^(System\.)?IO\.File$' -and $member[0] -match '^(WriteAllText|WriteAllLines|WriteAllBytes|AppendAllText|AppendAllLines|Create|CreateText|Copy|Move|Replace)$') {
        if ($null -ne $member[0]) { $name = '@file:' + $member[0] }
        $arguments = @()
        foreach ($argument in $_.Arguments) { $arguments += Read-Literal $argument $_.Extent.StartOffset }
      }
      @{ name = $name; arguments = $arguments; source = $_.Extent.Text; line = $_.Extent.StartLineNumber }
    })
    $commands += @($ast.FindAll({param($node) $node -is [System.Management.Automation.Language.FileRedirectionAst] -and -not $_.Append}, $true) | ForEach-Object {
      @{ name = '@overwrite'; arguments = @($_.Extent.Text); source = $_.Extent.Text; line = $_.Extent.StartLineNumber }
    })
  }
  [Console]::Out.Write((ConvertTo-Json -InputObject $commands -Depth 10 -Compress))
} catch {
  [Console]::Error.WriteLine($_.ToString())
  exit 1
}
`

export type ParsedPowerShellCommand = {
  name: string | null
  arguments: (string | null)[]
  source?: string
  line?: number
}

export const parsePowerShellCommands = (
  executable: string,
  source: string,
  signal?: AbortSignal,
  includeMutationEvidence = false
): Promise<ParsedPowerShellCommand[]> =>
  new Promise((resolve, reject) => {
    const child = execFile(
      executable,
      [
        '-NoLogo',
        '-NoProfile',
        '-NonInteractive',
        '-EncodedCommand',
        Buffer.from(
          `$includeMutationEvidence = $${includeMutationEvidence ? 'true' : 'false'}\n${parserScript}`,
          'utf16le'
        ).toString('base64')
      ],
      { windowsHide: true, maxBuffer: 1024 * 1024, signal, encoding: 'utf8' },
      (error, stdout) => {
        if (error) {
          reject(
            new Error('Shell search scope denied: PowerShell syntax inspection failed.', {
              cause: error
            })
          )
          return
        }
        try {
          const value: unknown = JSON.parse(stdout.replace(/^\uFEFF/, ''))
          if (
            !Array.isArray(value) ||
            value.some(
              (entry) =>
                !entry ||
                (entry.name !== null && typeof entry.name !== 'string') ||
                !Array.isArray(entry.arguments) ||
                entry.arguments.some((arg: unknown) => arg !== null && typeof arg !== 'string') ||
                (includeMutationEvidence &&
                  (typeof entry.source !== 'string' ||
                    !Number.isInteger(entry.line) ||
                    entry.line < 1))
            )
          )
            throw new Error('Invalid PowerShell parser output')
          resolve(value)
        } catch (cause) {
          reject(
            new Error('Shell search scope denied: invalid PowerShell syntax inspection result.', {
              cause
            })
          )
        }
      }
    )
    child.stdin?.on('error', () => undefined)
    child.stdin?.end(source)
  })
