<?php
/* Migrasjon 11, del 2 (K18): SMS-et på hver plass flyttes fra registeret i sms_register til sms_plass og sms_poster.
   Hver plass flyttes i sin egen transaksjon og kontrolleres: registeret settes sammen fra tabellene og må være helt likt det gamle.
   Er noe ulikt, stopper migrasjonen før den er merket som kjørt, og portalen viser «Oppdateres». Sikkerhetskopien er tatt først.
   sms_register endres ikke. Kan kjøres på nytt: plasser som er flyttet, hoppes over. */
declare(strict_types=1);
SmsLager::flyttManglende();
