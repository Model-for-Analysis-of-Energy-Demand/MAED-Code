<?php
// Checks that household demand, and space heating and air conditioning in services, follow the energy unit.
//
//   php docs/household-demand-fixes/check_energy_units.php
//
// It calculates temporary copies of the demo case with each energy unit, using MAED's own code, and compares
// them with the GWyr case. The input numbers stay the same, so 1 kWh becomes 1 MJ, 1 kcal, 1 kgoe or 1 kBTU,
// and the results should change by exactly these factors:
//   million x kWh  / 1000 = TWh  = 1/8.76 GWyr
//   million x MJ   / 1000 = PJ
//   million x kcal / 1000 = Tcal
//   million x kgoe / 1000 = Mtoe
//   million x kBTU        = GBTU
// The demo case itself is only read, and the copies are deleted at the end.

$root = dirname(__DIR__, 2);
$demo = "$root/storage/maedd/data/projects/admin/Demo MAEDD";
$projects = "$root/storage/maedd/data/projects";
$factors = ['GWyr' => 1 / 8.76, 'PJ' => 1, 'Tcal' => 1, 'Mtoe' => 1, 'GBTU' => 1000];

function removeFolder($folder)
{
    foreach (array_diff(scandir($folder), ['.', '..']) as $name) {
        is_dir("$folder/$name") ? removeFolder("$folder/$name") : unlink("$folder/$name");
    }
    rmdir($folder);
}

// Calculates a copy of the demo case with this energy unit, and gives its result tables by their SID
function calculate($unit)
{
    global $root, $demo, $projects;
    $name = "check_units_$unit";
    $folder = "$projects/$name";
    if (is_dir($folder)) {
        removeFolder($folder);
    }
    mkdir("$folder/result", 0777, true);
    foreach (glob("$demo/*.*") as $file) {
        copy($file, "$folder/" . basename($file));
    }
    $info = file_get_contents("$folder/geninf_data.xml");
    file_put_contents("$folder/geninf_data.xml", preg_replace('~<energyunit>.*?</energyunit>~', "<energyunit>$unit</energyunit>", $info));

    // stands in for the browser's cookies
    $cookies = tempnam(sys_get_temp_dir(), 'maed');
    file_put_contents($cookies, "<?php \$_COOKIE = ['maedtype' => 'maedd', 'titlecs' => '$name', 'langCookie' => 'en'];");
    $here = getcwd();
    chdir("$root/app/calculation");
    $ini = php_ini_loaded_file();
    exec(escapeshellarg(PHP_BINARY) . ($ini ? ' -c ' . escapeshellarg($ini) : '') . ' -d display_errors=0 -d log_errors=0 -d auto_prepend_file=' . escapeshellarg($cookies) . ' maedd_calculation.php');
    chdir($here);
    unlink($cookies);

    $tables = [];
    if (is_file("$folder/result/cal_results.xml")) {
        foreach (simplexml_load_file("$folder/result/cal_results.xml")->xpath('//row') as $row) {
            $tables[(int) $row->SID] = array_map('strval', (array) $row);
        }
    }
    removeFolder($folder);
    return $tables;
}

// the numbers that depend on the factor: table 14 is useful and 15 final energy in households; in table 16,
// SH_ and AC_ are the space heating and air conditioning of services
function energyResults($tables)
{
    $list = [];
    foreach ([14, 15, 16] as $table) {
        foreach ($tables[$table] ?? [] as $key => $value) {
            if (is_numeric($value) && (float) $value != 0 && ($table == 16 ? preg_match('~^(SH|AC)_\d{4}$~', $key) : preg_match('~^(Hou_|T_)~', $key))) {
                $list["$table $key"] = (float) $value;
            }
        }
    }
    return $list;
}

$base = energyResults(calculate('GWyr'));
if (count($base) == 0) {
    exit("The demo case could not be calculated.\n");
}
$failed = 0;
foreach ($factors as $unit => $factor) {
    $results = energyResults(calculate($unit));
    $wrong = 0;
    foreach ($base as $key => $value) {
        $expected = $value * $factor / $factors['GWyr'];
        if (abs(($results[$key] ?? 0) - $expected) > 1e-6 * abs($expected)) {
            $wrong++;
        }
    }
    $failed += $wrong;
    $key = '15 T_2010';
    printf("%-5s households 2010: %12.5f, expected %12.5f   %d of %d results wrong\n", $unit, $results[$key] ?? 0,
        $base[$key] * $factor / $factors['GWyr'], $wrong, count($base));
}
echo $failed ? "FAILED\n" : "OK\n";
exit($failed ? 1 : 0);
