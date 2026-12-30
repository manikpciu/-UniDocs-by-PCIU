#!/usr/bin/env bash
# Makes a small Azure server and puts UniDocs on it. Run it in Azure Cloud Shell (Bash):
#   bash <(curl -fsSL https://raw.githubusercontent.com/manikpciu/-UniDocs-by-PCIU/main/unidocs-new/deploy/azure.sh)
# Run it again to update the site. It never makes a second server.
set -euo pipefail
RAW=https://raw.githubusercontent.com/manikpciu/-UniDocs-by-PCIU/main/unidocs-new/deploy
LABEL=${1:-unidocs-pciu}
VM=unidocs
ADMIN=azureuser
KEY=$HOME/.ssh/unidocs_ed25519
[[ $LABEL =~ ^[a-z][a-z0-9-]{1,48}[a-z0-9]$ ]] || { echo "Use small letters, digits and - for the site name."; exit 1; }
az account show --query '{Account:user.name, Subscription:name}' -o table
[[ -f $KEY ]] || { mkdir -p ~/.ssh; ssh-keygen -q -t ed25519 -N '' -f "$KEY"; }

found=$(az vm list --query "[?tags.app=='unidocs'] | [0].[resourceGroup, name]" -o tsv | paste -sd' ')
if [[ -n $found ]]; then
  read -r group VM <<<"$found"
  echo "Your UniDocs server is already there. Updating it."
  az vm user update -g "$group" -n "$VM" -u $ADMIN --ssh-key-value "$KEY.pub" -o none
else
  # A student account may only use a few regions. Its own policy says which.
  allowed=$(az policy assignment list --disable-scope-strict-match --query "[].parameters.listOfAllowedLocations.value[]" -o tsv 2>/dev/null | tr 'A-Z' 'a-z' | tr -d ' \r' | sort -u || true)
  near="centralindia southindia southeastasia malaysiawest indonesiacentral eastasia uaenorth koreacentral japaneast japanwest"
  regions=""
  if [[ -n $allowed ]]; then
    for r in $near $allowed; do grep -qx "$r" <<<"$allowed" && [[ " $regions " != *" $r "* ]] && regions+=" $r"; done
  else regions=$near; fi
  echo "Regions to try:$regions"
  group=""
  for region in $regions; do
    host=$LABEL
    getent hosts "$LABEL.$region.cloudapp.azure.com" >/dev/null && host=$LABEL-$(openssl rand -hex 2)
    try=unidocs-$region
    [[ $(az group exists -n "$try") == false ]] || { echo "A group named $try is already there, skipping $region."; continue; }
    az group create -n "$try" -l "$region" --tags app=unidocs -o none 2>/tmp/unidocs-error || { echo "$region: not allowed."; continue; }
    # Both sizes are in the 12 month free allowance.
    for size in Standard_B2ats_v2 Standard_B1s; do
      echo "Making the server in $region ($size). This takes a few minutes."
      if az vm create -g "$try" -n "$VM" -l "$region" --image Ubuntu2404 --size "$size" \
          --admin-username $ADMIN --ssh-key-values "$KEY.pub" --public-ip-sku Standard --public-ip-address-dns-name "$host" \
          --os-disk-size-gb 64 --storage-sku Premium_LRS --tags app=unidocs --nsg-rule SSH -o none 2>/tmp/unidocs-error; then
        group=$try; break 2
      fi
      grep -oE '\(?(Code: )?[A-Z][A-Za-z]+(NotAvailable|Disallowed[A-Za-z]*|Exceeded|Failed|InUse)[A-Za-z]*' /tmp/unidocs-error | sort -u | head -3 || true
    done
    az group delete -n "$try" --yes --no-wait
  done
  if [[ -z $group ]]; then echo; echo "No region gave a server. The last answer from Azure was:"; tail -c 1500 /tmp/unidocs-error; exit 1; fi
  az vm open-port -g "$group" -n "$VM" --port 80,443 --priority 900 -o none
fi

site=$(az vm show -d -g "$group" -n "$VM" --query fqdns -o tsv)
[[ -n $site ]] || { echo "The server has no web address."; exit 1; }
ssh_to() { ssh -i "$KEY" -o StrictHostKeyChecking=accept-new -o ConnectTimeout=10 "$@"; }
echo "Waiting for the server..."
for _ in $(seq 30); do ssh_to $ADMIN@"$site" true 2>/dev/null && up=1 && break; sleep 5; done
[[ ${up:-} ]] || { echo "The server does not answer yet. Run this again in a few minutes."; exit 1; }
ssh_to $ADMIN@"$site" "curl -fsSL $RAW/install.sh -o /tmp/unidocs-install.sh && sudo bash /tmp/unidocs-install.sh $site"
if ! ssh_to $ADMIN@"$site" "sudo grep -q '^EMAIL_USER=.' /opt/unidocs/repo/unidocs-new/.env"; then ssh_to -t $ADMIN@"$site" sudo unidocs-setup; fi
echo; echo "Your site: https://$site"
