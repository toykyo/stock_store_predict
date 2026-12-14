param([Parameter(Mandatory=$true)][string]$File)
$ErrorActionPreference = 'Stop'
$source = (Resolve-Path -LiteralPath $File).Path
$rows = @(Import-Csv -LiteralPath $source -Encoding UTF8)
if ($rows.Count -eq 0) { throw 'CSV is empty' }
if ($rows[0].PSObject.Properties.Name -contains 'Timezone') { throw 'Timezone column already exists; refusing repeated conversion' }
$zone = [TimeZoneInfo]::FindSystemTimeZoneById('Eastern Standard Time')
$converted = 0
$unknown = 0
$rollovers = 0
$output = foreach ($row in $rows) {
    $originalDate = $row.Date
    $originalTime = $row.Time
    $timezone = 'America/New_York'
    if ($row.Time -match '^\d{2}:\d{2}$') {
        $local = [datetime]::ParseExact("$($row.Date) $($row.Time)", 'yyyy-MM-dd HH:mm', [Globalization.CultureInfo]::InvariantCulture)
        $local = [datetime]::SpecifyKind($local, [DateTimeKind]::Unspecified)
        if ($zone.IsInvalidTime($local) -or $zone.IsAmbiguousTime($local)) {
            throw "Ambiguous or invalid New York time: $local"
        }
        $utc = [TimeZoneInfo]::ConvertTimeToUtc($local, $zone)
        $row.Date = $utc.ToString('yyyy-MM-dd')
        $row.Time = $utc.ToString('HH:mm')
        $timezone = 'UTC'
        $converted++
        if ($row.Date -ne $originalDate) { $rollovers++ }
    } else { $unknown++ }
    $row | Add-Member -NotePropertyName Timezone -NotePropertyValue $timezone
    $row | Add-Member -NotePropertyName OriginalDate -NotePropertyValue $originalDate
    $row | Add-Member -NotePropertyName OriginalTime -NotePropertyValue $originalTime
    $row
}
$backup = "$source.new-york.bak"
if (Test-Path -LiteralPath $backup) { throw 'Backup already exists; refusing overwrite' }
Copy-Item -LiteralPath $source -Destination $backup
$temp = "$source.utc.tmp"
$output | Export-Csv -LiteralPath $temp -NoTypeInformation -Encoding UTF8
Move-Item -LiteralPath $temp -Destination $source -Force
[pscustomobject]@{ File=$source; Rows=$rows.Count; Converted=$converted; DateRollovers=$rollovers; UnknownTime=$unknown; Backup=$backup } | ConvertTo-Json
